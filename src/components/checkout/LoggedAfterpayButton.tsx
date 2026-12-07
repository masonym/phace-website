'use client';

import { useContext, useEffect, useRef } from 'react';
import { AfterpayContext, AfterpayProvider } from 'react-square-web-payments-sdk';
import type * as SquareWeb from '@square/web-sdk';

/** The parts of Square's tokenize result we use */
export interface AfterpayTokenResult {
    status: SquareWeb.TokenStatus | 'Exception';
    token?: string;
    errors?: Array<Partial<SquareWeb.TokenError>>;
}

interface Props {
    /** Called with a successful Afterpay token, ready to send to /api/square-payment */
    onToken: (result: AfterpayTokenResult) => void | Promise<void>;
    /** Called when Afterpay returns anything but OK (cancelled, declined, error) or throws */
    onFailure: (result: AfterpayTokenResult) => void;
}

const BUTTON_ID = 'phace-afterpay-button';

/**
 * Same as the library's <Afterpay /> button, except it reports failed tokenize results.
 * The library only passes on successful results and logs the rest to the shopper's
 * browser console, so Afterpay popup failures were invisible to us.
 */
function AfterpayButtonInner({ onToken, onFailure }: Props) {
    const afterpay = useContext(AfterpayContext);
    const busy = useRef(false);

    useEffect(() => {
        if (!afterpay) return;
        afterpay.attach(`#${BUTTON_ID}`, {
            buttonColor: 'black',
            buttonType: 'buy_now_with_afterpay',
            finalCtaButtonType: 'buy_now',
            useCustomButton: false,
        });
        return () => {
            afterpay.destroy();
        };
    }, [afterpay]);

    const handleClick = async () => {
        if (!afterpay || busy.current) return;
        busy.current = true;
        try {
            const result = (await afterpay.tokenize()) as AfterpayTokenResult;
            if (result.status === 'OK') {
                await onToken(result);
            } else {
                onFailure(result);
            }
        } catch (err) {
            onFailure({ status: 'Exception', errors: [{ message: err instanceof Error ? err.message : String(err) }] });
        } finally {
            busy.current = false;
        }
    };

    return (
        <div id={BUTTON_ID} onClick={handleClick}>
            {afterpay ? null : <span className="text-sm text-gray-500">Loading Afterpay…</span>}
        </div>
    );
}

export default function LoggedAfterpayButton(props: Props) {
    return (
        <AfterpayProvider>
            <AfterpayButtonInner {...props} />
        </AfterpayProvider>
    );
}
