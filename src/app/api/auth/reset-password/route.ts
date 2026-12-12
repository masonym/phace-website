import { NextResponse } from 'next/server';
import { AuthService } from '@/lib/services/authService';
import { authErrorResponse } from '@/lib/auth/authErrors';

export async function POST(request: Request) {
    try {
        const { email, code, newPassword } = await request.json();
        
        if (!email || !code || !newPassword) {
            return NextResponse.json(
                { error: 'Email, code, and new password are required' },
                { status: 400 }
            );
        }

        await AuthService.confirmForgotPassword(email, code, newPassword);
        
        return NextResponse.json({ message: 'Password reset successfully' });
    } catch (error: any) {
        console.error('Reset password error:', error);
        return authErrorResponse(error, 'Failed to reset password');
    }
}
