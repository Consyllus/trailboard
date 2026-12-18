declare module 'sidecar_sdk' {
  export class Response {
    constructor(
      body: string | Buffer,
      init?: {
        status?: number;
        contentType?: string;
        headers?: Record<string, string>;
      }
    );
  }

  export class SidecarApp {
    page(route: string, handler: (data?: Record<string, any>) => Response | string | Promise<Response | string>): void;
    api(
      route: string,
      handler: (data?: Record<string, any>) => any | Promise<any>,
      method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
    ): void;
    run(): void;
    close(): Promise<void>;
  }
}
