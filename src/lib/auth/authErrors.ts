import { NextResponse } from 'next/server';

/**
 * Cognito never says whether an email has an account (the pool prevents user
 * existence errors), so "no account" and "wrong password" share one message.
 * That message has to cover both, or people with no account keep resetting a
 * password that was never the problem.
 */
export const WRONG_EMAIL_OR_PASSWORD =
    "That email and password don't match an account. Check that it's the email you signed up with, " +
    "or create an account. You don't need an account to book an appointment.";

const TOO_MANY_ATTEMPTS = 'Too many attempts. Please wait a few minutes and try again.';

function messageFor(error: any): { message: string; status: number } | null {
    const name: string = error?.name ?? '';
    const text: string = error?.message ?? '';

    switch (name) {
        case 'NotAuthorizedException':
            if (/disabled/i.test(text)) {
                return { message: 'This account has been disabled. Please contact us for help.', status: 403 };
            }
            if (/attempts exceeded/i.test(text)) {
                return { message: TOO_MANY_ATTEMPTS, status: 429 };
            }
            if (/session/i.test(text)) {
                return { message: 'Your sign-in session expired. Please sign in again.', status: 401 };
            }
            return { message: WRONG_EMAIL_OR_PASSWORD, status: 401 };
        case 'UserNotFoundException':
            return { message: WRONG_EMAIL_OR_PASSWORD, status: 401 };
        case 'CodeMismatchException':
            return { message: "That code isn't right. Check the most recent email we sent and try again.", status: 400 };
        case 'ExpiredCodeException':
            return { message: 'That code has expired. Please request a new one.', status: 400 };
        case 'InvalidPasswordException':
            return { message: text.replace(/^Password does not conform to policy:\s*/i, '') || 'That password is not allowed.', status: 400 };
        case 'UsernameExistsException':
            return { message: 'An account with this email already exists. Try signing in, or reset your password.', status: 409 };
        case 'LimitExceededException':
        case 'TooManyRequestsException':
        case 'TooManyFailedAttemptsException':
            return { message: TOO_MANY_ATTEMPTS, status: 429 };
        case 'InvalidParameterException':
            if (/no registered\/verified email/i.test(text)) {
                return {
                    message: "This account's email was never verified, so we can't send a reset code. Please contact us for help.",
                    status: 400,
                };
            }
            return null;
        default:
            return null;
    }
}

/** A JSON error response with a message a client can act on. */
export function authErrorResponse(error: any, fallback: string) {
    const known = messageFor(error);
    return NextResponse.json(
        { error: known?.message ?? fallback },
        { status: known?.status ?? 500 },
    );
}
