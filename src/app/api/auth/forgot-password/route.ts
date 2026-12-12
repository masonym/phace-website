import { NextResponse } from 'next/server';
import { AuthService } from '@/lib/services/authService';
import { authErrorResponse } from '@/lib/auth/authErrors';

export async function POST(request: Request) {
    try {
        const { email } = await request.json();
        
        if (!email) {
            return NextResponse.json(
                { error: 'Email is required' },
                { status: 400 }
            );
        }

        await AuthService.forgotPassword(email);
        
        return NextResponse.json({ message: 'Reset code sent successfully' });
    } catch (error: any) {
        console.error('Forgot password error:', error);
        return authErrorResponse(error, 'Failed to send reset code');
    }
}
