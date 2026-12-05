declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    DOIS_INGRESSOS_HOSTED_DEV?: string;
    BUCKET?: R2Bucket;
  }
}
