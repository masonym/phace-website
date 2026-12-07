import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
    createAppointmentWithMultipleSegments,
    SlotUnavailableError,
} from '@/lib/services/squareBookingService';

const consentAnswerSchema = z.object({
    questionId: z.string(),
    question: z.string(),
    answer: z.string(),
    timestamp: z.string(),
});

const bookingRequestSchema = z.object({
    serviceId: z.string().min(1).optional(),
    variationId: z.string().min(1).optional(),
    staffId: z.string().min(1),
    startTime: z.string().min(1),
    clientName: z.string().min(1),
    clientEmail: z.string().email(),
    clientPhone: z.string().default(''),
    notes: z.string().optional(),
    addons: z.array(z.string()).default([]),
    consentFormResponses: z.array(z.object({
        formId: z.string(),
        formTitle: z.string(),
        responses: z.array(consentAnswerSchema),
    })).default([]),
    paymentNonce: z.string().optional(),
}).refine(value => value.serviceId ?? value.variationId, {
    message: 'Service ID or Variation ID is required',
});

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Failed to create appointment';
}

export async function POST(request: Request) {
    const parsed = bookingRequestSchema.safeParse(await request.json());
    if (!parsed.success) {
        return NextResponse.json(
            { error: 'Invalid booking request', issues: parsed.error.flatten() },
            { status: 400 }
        );
    }

    const serviceId = parsed.data.variationId ?? parsed.data.serviceId;
    if (!serviceId) {
        return NextResponse.json({ error: 'Service ID or Variation ID is required' }, { status: 400 });
    }

    try {
        const appointment = await createAppointmentWithMultipleSegments({
            clientEmail: parsed.data.clientEmail,
            clientName: parsed.data.clientName,
            clientPhone: parsed.data.clientPhone,
            staffId: parsed.data.staffId,
            serviceId,
            addons: parsed.data.addons,
            startTime: parsed.data.startTime,
            consentFormResponses: parsed.data.consentFormResponses,
            notes: parsed.data.notes,
            paymentNonce: parsed.data.paymentNonce,
        });
        return NextResponse.json(appointment);
    } catch (error) {
        if (error instanceof SlotUnavailableError) {
            return NextResponse.json({ error: error.message }, { status: 409 });
        }
        console.error('Error creating appointment:', error);
        return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
    }
}
