import { createClient } from '@supabase/supabase-js';
import { v2 as cloudinary } from 'cloudinary';

/**
 * Cloud Object Storage Adapter
 *
 * IMPORTANT: CampusDrive NEVER stores uploaded files on the server's local disk.
 * Supported cloud object storage providers:
 *   - "supabase"   (Supabase Storage private bucket — recommended default)
 *   - "cloudinary" (Cloudinary raw/authenticated object storage)
 */

function createSupabaseProvider() {
  let client = null;
  let bucketChecked = false;

  function getConfig() {
    const url = process.env.SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'campusdrive-files';
    if (!url || !serviceRoleKey) {
      const err = new Error(
        'Supabase Storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in environment variables.'
      );
      err.status = 503;
      throw err;
    }
    return { url, serviceRoleKey, bucket };
  }

  function getClient() {
    const { url, serviceRoleKey, bucket } = getConfig();
    if (!client) {
      client = createClient(url, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
    return { client, bucket };
  }

  async function ensureBucket() {
    const { client: sb, bucket } = getClient();
    if (bucketChecked) return { client: sb, bucket };

    const { data, error } = await sb.storage.getBucket(bucket);
    if (error || !data) {
      const { error: createErr } = await sb.storage.createBucket(bucket, {
        public: false,
      });
      if (createErr && !String(createErr.message).toLowerCase().includes('already exists')) {
        throw new Error(`Failed to initialize Supabase bucket "${bucket}": ${createErr.message}`);
      }
    }
    bucketChecked = true;
    return { client: sb, bucket };
  }

  return {
    name: 'supabase',
    async uploadObject({ key, buffer, mimeType }) {
      const { client: sb, bucket } = await ensureBucket();
      const { error } = await sb.storage.from(bucket).upload(key, buffer, {
        contentType: mimeType,
        upsert: true,
      });
      if (error) {
        throw new Error(`Supabase Storage upload failed: ${error.message}`);
      }
      return { provider: 'supabase', storageKey: key };
    },

    async downloadObject({ key }) {
      const { client: sb, bucket } = await ensureBucket();
      const { data, error } = await sb.storage.from(bucket).download(key);
      if (error || !data) {
        const err = new Error(`Failed to download object from Supabase Storage: ${error?.message || 'Not found'}`);
        err.status = error?.statusCode === 404 ? 404 : 502;
        throw err;
      }
      const arrayBuffer = await data.arrayBuffer();
      return Buffer.from(arrayBuffer);
    },

    async deleteObject({ key }) {
      const { client: sb, bucket } = await ensureBucket();
      const { error } = await sb.storage.from(bucket).remove([key]);
      if (error) {
        console.warn(`Supabase Storage delete warning for ${key}:`, error.message);
      }
    },
  };
}

function createCloudinaryProvider() {
  let configured = false;

  function ensureConfigured() {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) {
      const err = new Error(
        'Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.'
      );
      err.status = 503;
      throw err;
    }
    if (!configured) {
      cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret });
      configured = true;
    }
    return process.env.CLOUDINARY_FOLDER || 'campusdrive';
  }

  return {
    name: 'cloudinary',
    async uploadObject({ key, buffer }) {
      const folder = ensureConfigured();
      const publicId = `${folder}/${key.replace(/\.[^/.]+$/, '')}`;
      const result = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            resource_type: 'raw',
            public_id: publicId,
            type: 'authenticated',
            overwrite: true,
          },
          (error, res) => (error ? reject(error) : resolve(res))
        );
        stream.end(buffer);
      });
      return { provider: 'cloudinary', storageKey: result.public_id };
    },

    async downloadObject({ key }) {
      ensureConfigured();
      const signedUrl = cloudinary.utils.private_download_url(key, '', {
        resource_type: 'raw',
        type: 'authenticated',
        expires_at: Math.floor(Date.now() / 1000) + 120,
      });
      const res = await fetch(signedUrl);
      if (!res.ok) {
        const err = new Error(`Failed to fetch object from Cloudinary (${res.status}).`);
        err.status = res.status === 404 ? 404 : 502;
        throw err;
      }
      const arrayBuffer = await res.arrayBuffer();
      return Buffer.from(arrayBuffer);
    },

    async deleteObject({ key }) {
      ensureConfigured();
      await cloudinary.uploader.destroy(key, {
        resource_type: 'raw',
        type: 'authenticated',
      });
    },
  };
}

export function createStorageService(customProvider) {
  if (customProvider) return customProvider;

  const providerName = (process.env.STORAGE_PROVIDER || 'supabase').toLowerCase();
  if (providerName === 'cloudinary') {
    return createCloudinaryProvider();
  }
  return createSupabaseProvider();
}
