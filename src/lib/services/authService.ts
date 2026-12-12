import {
    SignUpCommand,
    InitiateAuthCommand,
    ConfirmSignUpCommand,
    ForgotPasswordCommand,
    ConfirmForgotPasswordCommand,
    RespondToAuthChallengeCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { cognitoClient, COGNITO_CONFIG } from "../aws-config";

/** Emails are stored and looked up in lowercase, without surrounding spaces. */
export function normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
}

/**
 * The user pool's usernames are case-sensitive, and a few accounts were made
 * before emails were lowercased. Try the lowercased email first, then the
 * email as typed, so those accounts keep working.
 */
function emailCandidates(email: string): string[] {
    return Array.from(new Set([normalizeEmail(email), email.trim()]));
}

/** Errors Cognito gives for an email with no account, as well as a wrong password or code. */
const NO_SUCH_ACCOUNT_ERRORS = ["NotAuthorizedException", "UserNotFoundException", "CodeMismatchException"];

/** True for the errors that say nothing beyond "no such account, or wrong password or code". */
function isGenericRefusal(error: any): boolean {
    return error?.name === "UserNotFoundException"
        || error?.name === "CodeMismatchException"
        || (error?.name === "NotAuthorizedException" && /incorrect username or password/i.test(error?.message ?? ""));
}

/**
 * Runs `attempt` for each spelling of the email until one is not refused as
 * an unknown account. A thrown error carries `username`: the spelling it came from.
 * When every spelling is refused, the most specific refusal is thrown (e.g. a
 * disabled account rather than the other spelling's "incorrect username or password").
 */
async function withEmailCandidates<T>(email: string, attempt: (username: string) => Promise<T>): Promise<T> {
    let kept: any;
    for (const username of emailCandidates(email)) {
        try {
            return await attempt(username);
        } catch (error: any) {
            if (error && typeof error === "object") error.username = username;
            if (!NO_SUCH_ACCOUNT_ERRORS.includes(error?.name)) throw error;
            if (!kept || isGenericRefusal(kept)) kept = error;
        }
    }
    throw kept;
}

export class AuthService {
    static async signUp(email: string, password: string, name: string) {
        const command = new SignUpCommand({
            ClientId: COGNITO_CONFIG.ClientId,
            Username: normalizeEmail(email),
            Password: password,
            UserAttributes: [
                {
                    Name: "name",
                    Value: name,
                },
                {
                    Name: "email",
                    Value: normalizeEmail(email),
                },
            ],
        });

        return await cognitoClient.send(command);
    }

    /** Returns Cognito's result and `username`: the spelling of the email the account is under. */
    static async signIn(email: string, password: string) {
        return withEmailCandidates(email, async (username) => {
            const command = new InitiateAuthCommand({
                AuthFlow: "USER_PASSWORD_AUTH",
                ClientId: COGNITO_CONFIG.ClientId,
                AuthParameters: {
                    USERNAME: username,
                    PASSWORD: password,
                },
            });

            const result = await cognitoClient.send(command);

            // Check if this is a temporary password that needs to be changed
            if (result.ChallengeName === 'NEW_PASSWORD_REQUIRED') {
                throw {
                    name: 'NewPasswordRequired',
                    message: 'You must set a new password before you can sign in',
                    session: result.Session,
                    challengeParameters: result.ChallengeParameters
                };
            }

            return { ...result, username };
        });
    }

    static async refreshSession(refreshToken: string) {
        const command = new InitiateAuthCommand({
            AuthFlow: "REFRESH_TOKEN_AUTH",
            ClientId: COGNITO_CONFIG.ClientId,
            AuthParameters: {
                REFRESH_TOKEN: refreshToken,
            },
        });

        return await cognitoClient.send(command);
    }

    static async setNewPassword(email: string, newPassword: string, session: string) {
        const command = new RespondToAuthChallengeCommand({
            ClientId: COGNITO_CONFIG.ClientId,
            ChallengeName: 'NEW_PASSWORD_REQUIRED',
            Session: session,
            ChallengeResponses: {
                // The spelling sign-in found the account under, so not lowercased
                USERNAME: email.trim(),
                NEW_PASSWORD: newPassword,
            },
        });

        return await cognitoClient.send(command);
    }

    static async confirmSignUp(email: string, code: string) {
        return withEmailCandidates(email, (username) =>
            cognitoClient.send(new ConfirmSignUpCommand({
                ClientId: COGNITO_CONFIG.ClientId,
                Username: username,
                ConfirmationCode: code,
            }))
        );
    }

    /**
     * Cognito reports success for an email with no account and sends nothing,
     * so there is no way to tell which spelling is real: ask for every one.
     * At most one is an account that gets the email.
     */
    static async forgotPassword(email: string) {
        for (const username of emailCandidates(email)) {
            await cognitoClient.send(new ForgotPasswordCommand({
                ClientId: COGNITO_CONFIG.ClientId,
                Username: username,
            }));
        }
    }

    static async confirmForgotPassword(
        email: string,
        code: string,
        newPassword: string
    ) {
        return withEmailCandidates(email, (username) =>
            cognitoClient.send(new ConfirmForgotPasswordCommand({
                ClientId: COGNITO_CONFIG.ClientId,
                Username: username,
                ConfirmationCode: code,
                Password: newPassword,
            }))
        );
    }
}
