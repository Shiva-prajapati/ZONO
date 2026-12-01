'use client';

import { getAccessToken } from '@/lib/api-fetch';
import { supabase } from '@/lib/supabase';

export interface UploadResult {
  url: string;
  path?: string;
  size?: number;
  error?: string;
}

/**
 * Compresses raster images client-side (max 1600px, quality 0.82) to make mobile uploads
 * dramatically faster and conserve bandwidth while preserving GIF animations untouched.
 */
export async function compressImageFile(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1600;
      let { width, height } = img;

      if (width <= maxDim && height <= maxDim && file.size < 350 * 1024) {
        resolve(file);
        return;
      }

      if (width > height && width > maxDim) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else if (height > maxDim) {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      const outputMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const ext = outputMime === 'image/webp' ? 'webp' : 'jpg';
          const newName = file.name.replace(/\.[^.]+$/, '') + `.${ext}`;
          resolve(new File([blob], newName, { type: outputMime }));
        },
        outputMime,
        0.82
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export async function uploadMediaFile(
  rawFile: File,
  bucket: 'chat-attachments' | 'moments' | 'avatars' = 'chat-attachments',
  options?: {
    conversationId?: string;
    onProgress?: (percent: number) => void;
  }
): Promise<UploadResult> {
  try {
    const file = rawFile.type.startsWith('image/') ? await compressImageFile(rawFile) : rawFile;
    const token = await getAccessToken();

    if (token) {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('bucket', bucket);
      if (options?.conversationId) {
        formData.append('conversationId', options.conversationId);
      }

      const result = await new Promise<UploadResult>((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/media/upload');
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable && options?.onProgress) {
            const pct = Math.min(99, Math.round((e.loaded / e.total) * 100));
            options.onProgress(pct);
          }
        };

        xhr.onload = () => {
          options?.onProgress?.(100);
          try {
            const json = JSON.parse(xhr.responseText);
            if (xhr.status >= 200 && xhr.status < 300 && json.url) {
              resolve({ url: json.url, path: json.path, size: json.size || file.size });
            } else {
              resolve({ url: '', error: json.error || `Upload failed (${xhr.status})` });
            }
          } catch {
            resolve({ url: '', error: 'Invalid upload response' });
          }
        };

        xhr.onerror = () => resolve({ url: '', error: 'Network error during upload' });
        xhr.send(formData);
      });

      if (result.url || result.error) {
        return result;
      }
    }

    // Direct Supabase upload fallback if session isn't hydrated yet
    const fileExt = file.name.split('.').pop()?.toLowerCase() || 'bin';
    const filePath = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}.${fileExt}`;
    const { error } = await supabase.storage.from(bucket).upload(filePath, file, {
      cacheControl: '3600',
      upsert: false,
    });

    if (error) {
      return { url: '', error: error.message };
    }

    if (bucket === 'avatars') {
      const { data: pub } = supabase.storage.from(bucket).getPublicUrl(filePath);
      return { url: pub.publicUrl, path: filePath, size: file.size };
    }

    const { data: signed } = await supabase.storage
      .from(bucket)
      .createSignedUrl(filePath, 60 * 60 * 24 * 7);

    return {
      url: signed?.signedUrl || '',
      path: filePath,
      size: file.size,
      error: signed?.signedUrl ? undefined : 'Failed to create signed media URL',
    };
  } catch (err: any) {
    return { url: '', error: err?.message || 'Upload failed' };
  }
}
