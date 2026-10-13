import 'server-only';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

let client: S3Client | undefined;

function config() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) throw new Error('Cloudflare R2 n’est pas configuré côté serveur.');
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

function getClient() {
  if (!client) {
    const { accountId, accessKeyId, secretAccessKey } = config();
    client = new S3Client({
      region: 'auto',
      endpoint: process.env.R2_ENDPOINT || `https://${accountId}.r2.cloudflarestorage.com`,
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    });
  }
  return client;
}

export async function putLogo(key: string, body: Buffer, contentType: string) {
  const { bucket } = config();
  await getClient().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentLength: body.byteLength, ContentType: contentType, CacheControl: 'private, max-age=3600' }));
}

export async function getLogo(key: string) {
  const { bucket } = config();
  return getClient().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
}
