import { UploaderUtils } from '../uploader/uploaderUtils';
import S3 from 'aws-sdk/clients/s3';

export interface R2Setting {
  accessKeyId: string;
  secretAccessKey: string;
  endpoint: string;
  bucketName: string;
  path: string;
  customDomainName: string;
}

export class R2Uploader {
  private readonly r2: S3;
  private readonly bucket: string;
  private readonly pathTemplate: string;
  private readonly customDomainName: string;

  constructor(setting: R2Setting) {
    this.r2 = new S3({
      accessKeyId: setting.accessKeyId,
      secretAccessKey: setting.secretAccessKey,
      endpoint: setting.endpoint,
      region: 'auto', // Cloudflare R2 uses 'auto' region
      s3ForcePathStyle: true, // Needed for Cloudflare R2
      signatureVersion: 'v4', // Cloudflare R2 uses v4 signatures
    });
    this.bucket = setting.bucketName;
    this.pathTemplate = setting.path;
    this.customDomainName = setting.customDomainName;
  }

  async upload(file: File, contentType: string): Promise<string> {
    const arrayBuffer = await this.readFileAsArrayBuffer(file);
    const uint8Array = new Uint8Array(arrayBuffer);
    let path = UploaderUtils.generateName(this.pathTemplate, file.name);
    path = path.replace(/^\/+/, ''); // remove the /

    const params = {
      Bucket: this.bucket,
      Key: path,
      Body: uint8Array,
      ContentType: contentType,
    };

    const result = await this.r2.upload(params).promise();
    const domain = this.customDomainName.trim();
    if (!domain) return result.Location;

    const key = path.split('/').map(encodeURIComponent).join('/');
    return UploaderUtils.customizeDomainName(key, domain);
  }

  private readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    });
  }
}
