import { SquareClient, SquareEnvironment } from 'square';

const accessToken = process.env.SQUARE_ACCESS_TOKEN;
if (!accessToken) throw new Error('SQUARE_ACCESS_TOKEN is required');

export const squareClient = new SquareClient({
    token: accessToken,
    environment: process.env.SQUARE_ENVIRONMENT === 'production'
        ? SquareEnvironment.Production
        : SquareEnvironment.Sandbox,
});

export function squareLocationId(): string {
    const locationId = process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID;
    if (!locationId) throw new Error('NEXT_PUBLIC_SQUARE_LOCATION_ID is required');
    return locationId;
}
