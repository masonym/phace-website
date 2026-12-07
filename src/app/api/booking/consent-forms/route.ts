import type { NextRequest} from 'next/server';
import { NextResponse } from 'next/server';
import { 
    GetCommand,
    QueryCommand,
    PutCommand,
    UpdateCommand,
    DeleteCommand,
} from '@aws-sdk/lib-dynamodb';
import type { QueryCommandInput } from '@aws-sdk/lib-dynamodb';
import { normalizeConsentForm } from '@/lib/utils/consentForms';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { v4 as uuidv4 } from 'uuid';

import { dynamoDb as docClient } from '@/lib/aws-config';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** A stored item keeps the form's ID in the sort key `sk`, not in `id` */
function serializeForm(input: unknown) {
    const item = isRecord(input) ? input : {};
    const form = normalizeConsentForm({ ...item, id: item.sk });
    return {
        ...form,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : undefined,
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : undefined,
    };
}

// GET /api/booking/consent-forms?id={formId} — fetch single form by ID (public, no auth)
// GET /api/booking/consent-forms?serviceId={serviceId} — fetch forms for a service
export async function GET(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url);
        const id = searchParams.get('id');
        const serviceId = searchParams.get('serviceId');

        // Fetch a single form by ID
        if (id) {
            const command = new GetCommand({
                TableName: 'phace-forms',
                Key: { pk: 'CONSENT_FORM', sk: id },
            });
            const response = await docClient.send(command);
            if (!response.Item) {
                return NextResponse.json({ error: 'Form not found' }, { status: 404 });
            }
            return NextResponse.json(serializeForm(response.Item));
        }

        const expressionValues: Record<string, unknown> = { ':pk': 'CONSENT_FORM' };
        const queryParams: QueryCommandInput = {
            TableName: 'phace-forms',
            KeyConditionExpression: 'pk = :pk',
            ExpressionAttributeValues: expressionValues,
            ProjectionExpression: 'sk, title, content, serviceIds, isActive, sections, version, createdAt, updatedAt',
        };

        // Add service-specific filtering only if serviceId is provided
        if (serviceId) {
            queryParams.FilterExpression = 'contains(serviceIds, :serviceId) and isActive = :isActive';
            expressionValues[':serviceId'] = serviceId;
            expressionValues[':isActive'] = true;
        }

        const command = new QueryCommand(queryParams);
        const response = await docClient.send(command);
        const forms = (response.Items ?? []).map(serializeForm);

        return NextResponse.json(forms);
    } catch (error) {
        console.error('Error fetching consent forms:', error);
        return NextResponse.json(
            { error: 'Failed to fetch consent forms' },
            { status: 500 }
        );
    }
}

// POST /api/booking/consent-forms
export async function POST(request: NextRequest) {
    try {
        const authError = await requireAdmin(request);
        if (authError) return authError;

        const data = normalizeConsentForm(await request.json());
        const now = new Date().toISOString();
        const item = {
            ...data,
            id: uuidv4(),
            version: 1,
            createdAt: now,
            updatedAt: now,
        };

        const { id, ...fields } = item;
        await docClient.send(new PutCommand({
            TableName: 'phace-forms',
            Item: { pk: 'CONSENT_FORM', sk: id, ...fields },
        }));

        return NextResponse.json(item);
    } catch (error) {
        console.error('Error creating consent form:', error);
        return NextResponse.json(
            { error: 'Failed to create consent form' },
            { status: 500 }
        );
    }
}

// PUT /api/booking/consent-forms
export async function PUT(request: NextRequest) {
    try {
        const authError = await requireAdmin(request);
        if (authError) return authError;

        const data = normalizeConsentForm(await request.json());
        if (!data.id) {
            return NextResponse.json(
                { error: 'Form ID is required' },
                { status: 400 }
            );
        }

        // Update in place so createdAt survives; each save bumps the version
        const result = await docClient.send(new UpdateCommand({
            TableName: 'phace-forms',
            Key: { pk: 'CONSENT_FORM', sk: data.id },
            ConditionExpression: 'attribute_exists(pk)',
            UpdateExpression: 'SET title = :title, serviceIds = :serviceIds, sections = :sections, isActive = :isActive, updatedAt = :now, version = if_not_exists(version, :zero) + :one',
            ExpressionAttributeValues: {
                ':title': data.title,
                ':serviceIds': data.serviceIds,
                ':sections': data.sections,
                ':isActive': data.isActive,
                ':now': new Date().toISOString(),
                ':zero': 0,
                ':one': 1,
            },
            ReturnValues: 'ALL_NEW',
        }));

        if (!result.Attributes) throw new Error('Updated form was not returned');
        return NextResponse.json(serializeForm(result.Attributes));
    } catch (error) {
        if (error instanceof Error && error.name === 'ConditionalCheckFailedException') {
            return NextResponse.json({ error: 'This form no longer exists' }, { status: 404 });
        }
        console.error('Error updating consent form:', error);
        return NextResponse.json(
            { error: 'Failed to update consent form' },
            { status: 500 }
        );
    }
}

// DELETE /api/booking/consent-forms?id={formId}
export async function DELETE(request: NextRequest) {
    try {
        const authError = await requireAdmin(request);
        if (authError) return authError;

        const { searchParams } = new URL(request.url);
        const formId = searchParams.get('id');

        if (!formId) {
            return NextResponse.json(
                { error: 'Form ID is required' },
                { status: 400 }
            );
        }

        const command = new DeleteCommand({
            TableName: 'phace-forms',
            Key: {
                pk: 'CONSENT_FORM',
                sk: formId,
            },
        });

        await docClient.send(command);

        return new NextResponse(null, { status: 204 });
    } catch (error) {
        console.error('Error deleting consent form:', error);
        return NextResponse.json(
            { error: 'Failed to delete consent form' },
            { status: 500 }
        );
    }
}
