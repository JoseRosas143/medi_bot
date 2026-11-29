import { createHash } from 'node:crypto';
import { supabaseAdmin as db } from '@/lib/supabase';

// Meta inbound message IDs use the wamid namespace. This temporary lease has its own key space.
export async function withHumanChatOperation<T>(phone: string, operation: () => Promise<T>): Promise<T | 'ocupada'> {
  const key = `panel-chat-lock:${createHash('sha256').update(phone).digest('hex')}`;
  const now = new Date();
  const holder = now.toISOString();
  const { error } = await db.from('whatsapp_receipts').insert({ message_id: key, created_at: holder });
  if (error?.code === '23505') {
    const expiry = new Date(now.getTime() - 60_000).toISOString();
    const { data } = await db.from('whatsapp_receipts').update({ created_at: holder })
      .eq('message_id', key).lt('created_at', expiry).select('message_id').maybeSingle().throwOnError();
    if (!data) return 'ocupada';
  } else if (error) {
    throw error;
  }

  try {
    return await operation();
  } finally {
    await db.from('whatsapp_receipts').delete().eq('message_id', key).eq('created_at', holder);
  }
}
