import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser, verifyConversationParticipant } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

/**
 * Generates a fresh authorized signed URL for private media (`chat-attachments` / `moments`)
 * only after confirming the caller is an authorized owner or partner.
 */
export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { bucket, filePath, conversationId } = await request.json();
    if (!bucket || !filePath || !['chat-attachments', 'moments'].includes(bucket)) {
      return NextResponse.json({ error: 'Invalid media reference' }, { status: 400 });
    }

    if (bucket === 'chat-attachments') {
      if (!conversationId) {
        return NextResponse.json({ error: 'conversationId is required' }, { status: 400 });
      }
      const { allowed } = await verifyConversationParticipant(conversationId, user.id);
      if (!allowed) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    } else if (bucket === 'moments') {
      const ownsPath = filePath.startsWith(`user_${user.id}/`);
      if (!ownsPath) {
        const { data: couple } = await supabaseAdmin
          .from('couple_spaces')
          .select('user1_id, user2_id')
          .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`)
          .maybeSingle();
        const partnerId = couple
          ? couple.user1_id === user.id
            ? couple.user2_id
            : couple.user1_id
          : null;
        if (!partnerId || !filePath.startsWith(`user_${partnerId}/`)) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
      }
    }

    const { data, error } = await supabaseAdmin.storage.from(bucket).createSignedUrl(filePath, 3600);
    if (error || !data?.signedUrl) {
      return NextResponse.json({ error: error?.message || 'Unable to sign URL' }, { status: 404 });
    }

    return NextResponse.json({ signedUrl: data.signedUrl });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Sign URL error' }, { status: 500 });
  }
}
