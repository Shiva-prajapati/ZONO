'use client';

import { supabase } from '@/lib/supabase';

export async function uploadMediaFile(
  file: File,
  bucket: 'chat-attachments' | 'moments' | 'avatars' = 'chat-attachments'
): Promise<{ url: string; error?: string }> {
  try {
    const fileExt = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const fileName = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}.${fileExt}`;
    const filePath = `${fileName}`;

    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: false,
      });

    if (error) {
      console.warn(`Supabase storage upload error to ${bucket}:`, error.message);
      // Fallback: convert to base64 data URL if bucket is not yet created in dev
      return convertFileToDataUrl(file);
    }

    // If avatar (public)
    if (bucket === 'avatars') {
      const { data: publicUrlData } = supabase.storage
        .from(bucket)
        .getPublicUrl(filePath);

      return { url: publicUrlData.publicUrl };
    }

    // For private moments and chat attachments: create signed URL (valid for 1 year)
    const { data: signedData, error: signedError } = await supabase.storage
      .from(bucket)
      .createSignedUrl(filePath, 60 * 60 * 24 * 365);

    if (signedError || !signedData?.signedUrl) {
      const { data: publicUrlData } = supabase.storage.from(bucket).getPublicUrl(filePath);
      return { url: publicUrlData.publicUrl };
    }

    return { url: signedData.signedUrl };
  } catch (err: any) {
    console.warn('Storage upload exception, fallback to data URL', err);
    return convertFileToDataUrl(file);
  }
}

function convertFileToDataUrl(file: File): Promise<{ url: string; error?: string }> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ url: reader.result as string });
    reader.onerror = () => resolve({ url: '', error: 'Failed to read file' });
    reader.readAsDataURL(file);
  });
}
