'use client';

import { useFormStatus } from 'react-dom';
import { IconBan } from '@tabler/icons-react';
import { cancelOrderAction } from '@/app/actions';
import { Spinner } from '@/components/spinner';

function Inner({ orderNo }: { orderNo: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      onClick={(e) => {
        if (!window.confirm(`Cancel ${orderNo} at the store? Only unpaid, pending orders can be cancelled.`)) {
          e.preventDefault();
        }
      }}
      className="inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[10px] text-front-300 transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50"
    >
      {pending ? <Spinner size={10} /> : <IconBan size={11} />}
      cancel
    </button>
  );
}

/** Cancel is only legitimate while the store still allows it: pending + unpaid. */
export function CancelOrder({ id, orderNo }: { id: number; orderNo: string }) {
  return (
    <form action={cancelOrderAction} className="mt-1">
      <input type="hidden" name="id" value={id} />
      <Inner orderNo={orderNo} />
    </form>
  );
}
