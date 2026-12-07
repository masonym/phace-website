import type { NextRequest} from 'next/server';
import { NextResponse } from 'next/server';

/**
 * Records checkout payment failures that happen in the browser and never reach Square,
 * e.g. Afterpay's popup returning an error. Without this they only show in the shopper's
 * browser console. Only whitelisted, non-personal fields are logged.
 */

const MAX_TEXT = 300;
const MAX_ERRORS = 5;

const text = (value: unknown) =>
    typeof value === 'string' ? value.slice(0, MAX_TEXT) : undefined;

export async function POST(req: NextRequest) {
    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    const errors = Array.isArray(body?.errors)
        ? body.errors.slice(0, MAX_ERRORS).map((e: any) => ({
            type: text(e?.type),
            field: text(e?.field),
            message: text(e?.message),
        }))
        : [];

    console.error('[Checkout Payment Error]', JSON.stringify({
        stage: text(body?.stage),
        paymentMethod: text(body?.paymentMethod),
        status: text(body?.status),
        fulfillmentMethod: text(body?.fulfillmentMethod),
        amountCents: Number.isFinite(body?.amountCents) ? body.amountCents : null,
        errors,
        message: text(body?.message),
        userAgent: text(req.headers.get('user-agent') ?? undefined),
    }));

    return NextResponse.json({ ok: true });
}
