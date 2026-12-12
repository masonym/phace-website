/**
 * @jest-environment node
 */
import { AuthService, normalizeEmail } from '../authService'
import { cognitoClient } from '@/lib/aws-config'
import { authErrorResponse, WRONG_EMAIL_OR_PASSWORD } from '@/lib/auth/authErrors'

jest.mock('@/lib/aws-config', () => ({
  cognitoClient: { send: jest.fn() },
  COGNITO_CONFIG: { ClientId: 'client-id' },
}))

const send = cognitoClient.send as jest.Mock

function cognitoError(name: string, message = name) {
  return Object.assign(new Error(message), { name })
}
const incorrect = () => cognitoError('NotAuthorizedException', 'Incorrect username or password.')

/** The USERNAME / Username each call to Cognito was made with. */
function usernamesSent(): string[] {
  return send.mock.calls.map(([command]) =>
    command.input.AuthParameters?.USERNAME ?? command.input.Username)
}

beforeEach(() => send.mockReset())

describe('normalizeEmail', () => {
  it('lowercases and trims', () => {
    expect(normalizeEmail('  Taryn.Poss@Hotmail.com ')).toBe('taryn.poss@hotmail.com')
  })
})

describe('AuthService.signUp', () => {
  it('stores the email lowercased', async () => {
    send.mockResolvedValue({ UserSub: 'sub' })
    await AuthService.signUp(' New@Example.com', 'pass!word', 'New Person')
    const input = send.mock.calls[0][0].input
    expect(input.Username).toBe('new@example.com')
    expect(input.UserAttributes).toContainEqual({ Name: 'email', Value: 'new@example.com' })
  })
})

describe('AuthService.signIn', () => {
  it('signs in with the lowercased email first', async () => {
    send.mockResolvedValue({ AuthenticationResult: { IdToken: 'id' } })
    const result = await AuthService.signIn('Client@Example.com ', 'pw')
    expect(usernamesSent()).toEqual(['client@example.com'])
    expect(result.username).toBe('client@example.com')
  })

  it('falls back to the email as typed, for accounts stored with capitals', async () => {
    send.mockRejectedValueOnce(incorrect()).mockResolvedValueOnce({ AuthenticationResult: { IdToken: 'id' } })
    const result = await AuthService.signIn('Client@Example.com', 'pw')
    expect(usernamesSent()).toEqual(['client@example.com', 'Client@Example.com'])
    expect(result.username).toBe('Client@Example.com')
  })

  it('tries only once when the email is already lowercase', async () => {
    send.mockRejectedValue(incorrect())
    await expect(AuthService.signIn('client@example.com', 'pw')).rejects.toMatchObject({ name: 'NotAuthorizedException' })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('does not retry an error that is not about the account being unknown', async () => {
    send.mockRejectedValue(cognitoError('UserNotConfirmedException'))
    await expect(AuthService.signIn('Client@Example.com', 'pw'))
      .rejects.toMatchObject({ name: 'UserNotConfirmedException', username: 'client@example.com' })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('keeps the more specific refusal when both spellings are refused', async () => {
    send
      .mockRejectedValueOnce(cognitoError('NotAuthorizedException', 'User is disabled.'))
      .mockRejectedValueOnce(incorrect())
    await expect(AuthService.signIn('Client@Example.com', 'pw')).rejects.toThrow('User is disabled.')
  })

  it('reports the spelling an account needing a new password is under', async () => {
    send
      .mockRejectedValueOnce(incorrect())
      .mockResolvedValueOnce({ ChallengeName: 'NEW_PASSWORD_REQUIRED', Session: 's' })
    await expect(AuthService.signIn('Client@Example.com', 'pw'))
      .rejects.toMatchObject({ name: 'NewPasswordRequired', session: 's', username: 'Client@Example.com' })
  })
})

describe('AuthService.forgotPassword', () => {
  it('asks for a code under each spelling, since Cognito hides which one exists', async () => {
    send.mockResolvedValue({})
    await AuthService.forgotPassword(' Client@Example.com')
    expect(usernamesSent()).toEqual(['client@example.com', 'Client@Example.com'])
  })

  it('asks once for an email that is already lowercase', async () => {
    send.mockResolvedValue({})
    await AuthService.forgotPassword('client@example.com')
    expect(usernamesSent()).toEqual(['client@example.com'])
  })
})

describe('AuthService.confirmForgotPassword', () => {
  it('tries the email as typed when the code does not match the lowercased one', async () => {
    send.mockRejectedValueOnce(cognitoError('CodeMismatchException')).mockResolvedValueOnce({})
    await AuthService.confirmForgotPassword('Client@Example.com', '123456', 'new-pass!')
    expect(usernamesSent()).toEqual(['client@example.com', 'Client@Example.com'])
  })

  it('reports an expired code without trying again', async () => {
    send.mockRejectedValue(cognitoError('ExpiredCodeException'))
    await expect(AuthService.confirmForgotPassword('Client@Example.com', '1', 'p')).rejects.toMatchObject({ name: 'ExpiredCodeException' })
    expect(send).toHaveBeenCalledTimes(1)
  })
})

describe('authErrorResponse', () => {
  async function body(error: unknown) {
    const response = authErrorResponse(error, 'Fallback')
    return { status: response.status, error: (await response.json()).error }
  }

  it('says a wrong email is as likely as a wrong password', async () => {
    expect(await body(incorrect())).toEqual({ status: 401, error: WRONG_EMAIL_OR_PASSWORD })
    expect(await body(cognitoError('UserNotFoundException'))).toEqual({ status: 401, error: WRONG_EMAIL_OR_PASSWORD })
  })

  it('tells disabled, locked-out and expired-session cases apart', async () => {
    expect((await body(cognitoError('NotAuthorizedException', 'User is disabled.'))).status).toBe(403)
    expect((await body(cognitoError('NotAuthorizedException', 'Password attempts exceeded'))).status).toBe(429)
    expect((await body(cognitoError('NotAuthorizedException', 'Invalid session for the user, session is expired.'))).error)
      .toMatch(/session expired/)
  })

  it('strips the policy prefix from password rules', async () => {
    expect((await body(cognitoError('InvalidPasswordException', 'Password does not conform to policy: Password must have symbol characters'))).error)
      .toBe('Password must have symbol characters')
  })

  it('falls back for errors it does not know', async () => {
    expect(await body(new Error('boom'))).toEqual({ status: 500, error: 'Fallback' })
  })
})
