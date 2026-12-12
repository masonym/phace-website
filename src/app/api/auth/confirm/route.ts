import type { NextRequest} from 'next/server';
import { NextResponse } from 'next/server';
import { AuthService } from '@/lib/services/authService';
import { authErrorResponse } from '@/lib/auth/authErrors';

export async function POST(request: NextRequest) {
  try {
    const { email, code } = await request.json();

    if (!email || !code) {
      return NextResponse.json(
        { error: 'Email and verification code are required' },
        { status: 400 }
      );
    }

    await AuthService.confirmSignUp(email, code);

    return NextResponse.json({ message: 'Email verified successfully' });
  } catch (error: any) {
    console.error('Email verification error:', error);
    return authErrorResponse(error, 'Failed to verify email');
  }
}
