import 'server-only';
import { openHumanChat, patientHumanSession, recordChatMessage } from '@/lib/human-chat';
import { withHumanChatOperation } from '@/lib/human-chat-operation';
import { supabaseAdmin as db } from '@/lib/supabase';
import { hasWhatsAppWindow, sendWhatsAppText, WhatsAppError } from '@/lib/whatsapp';

const receiptId = (id: string) => `panel-outbound:${id}`;

export function takePanelConversation(phone: string) {
  return withHumanChatOperation(phone, async () => await openHumanChat(phone) ? 'tomada' : 'cambio');
}

export function sendPanelReply(phone: string, session: string, id: string, text: string) {
  return withHumanChatOperation(phone, async () => {
    const patient = await patientHumanSession(phone);
    if (patient?.chat_mode !== 'WAITING_HUMAN' || patient.human_session_id !== session) return 'cambio';
    if (!hasWhatsAppWindow(patient.last_inbound_at)) return 'ventana';
    if (!process.env.WHATSAPP_TOKEN?.trim() || !process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()) return 'sin-configuracion';

    const key = receiptId(id);
    const { error } = await db.from('whatsapp_receipts').insert({ message_id: key });
    if (error?.code === '23505') return 'duplicada';
    if (error) throw error;

    try {
      await sendWhatsAppText(phone, text);
    } catch (error) {
      if (error instanceof WhatsAppError && error.status >= 400 && error.status < 500) {
        await db.from('whatsapp_receipts').update({ status: 'failed' }).eq('message_id', key);
        return error.code === 131047 ? 'ventana' : 'rechazada';
      }
      return 'incierta';
    }

    await db.from('whatsapp_receipts').update({ status: 'processed' }).eq('message_id', key);
    const saved = await recordChatMessage(phone, 'doctor', text, id).then(() => true, () => false);
    return saved ? 'aceptada' : 'aceptada-sin-historial';
  });
}
