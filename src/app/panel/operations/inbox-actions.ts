'use server';

import { redirect } from 'next/navigation';
import { closeHumanChatIfIdle } from '@/lib/human-chat';
import { sendPanelReply, takePanelConversation } from '@/lib/panel/inbox';
import { formText, panelOperationUrl, requirePanelStaff, setOperationValue, validOperationId } from '@/lib/panel/operation-session';
import { isWhatsAppPhone } from '@/lib/whatsapp';

const inbox = (form: FormData, result?: string) => panelOperationUrl('bandeja', result, formText(form, 'bandeja'));

export async function openInboxContact(form: FormData) {
  await requirePanelStaff();
  const phone = formText(form, 'contacto');
  if (phone && !isWhatsAppPhone(phone)) redirect(inbox(form, 'cambio'));
  await setOperationValue('contact', phone);
  redirect(inbox(form));
}

export async function changeInboxMode(form: FormData) {
  await requirePanelStaff();
  const phone = formText(form, 'contacto');
  const mode = formText(form, 'accion');
  const session = formText(form, 'sesion');
  if (!isWhatsAppPhone(phone) || (mode !== 'tomar' && mode !== 'cerrar') || (session && !validOperationId(session))) {
    redirect(inbox(form, 'cambio'));
  }

  const operation = mode === 'tomar' ? takePanelConversation(phone)
    : closeHumanChatIfIdle({ phone, human_session_id: session || null });
  const feedback = await operation.catch(() => 'error-modo');
  await setOperationValue('contact', phone);
  redirect(inbox(form, feedback));
}

export async function replyFromInbox(form: FormData) {
  await requirePanelStaff();
  const phone = formText(form, 'contacto');
  const session = formText(form, 'sesion');
  const id = formText(form, 'envio-id');
  const text = formText(form, 'mensaje');
  if (!isWhatsAppPhone(phone) || !validOperationId(session) || !validOperationId(id)) redirect(inbox(form, 'cambio'));
  if (!text || text.length > 4096) redirect(inbox(form, 'mensaje-invalido'));
  const feedback = await sendPanelReply(phone, session, id, text).catch(() => 'incierta');
  await setOperationValue('contact', phone);
  redirect(inbox(form, feedback));
}
