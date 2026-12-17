/**
 * 模块间服务注册表。
 *
 * 模块通过声明合并扩展 ServiceMap，例如：
 *   declare module '../../core/services.js' {
 *     interface ServiceMap { projects: ProjectsService }
 *   }
 * 其他模块用 services.get('projects') 获取；提供方模块被关闭时返回 undefined，
 * 调用方需自行降级。core 不依赖任何具体模块。
 */
// eslint-disable-next-line @typescript-eslint/no-empty-interface
export interface ServiceMap {}

export class ServiceRegistry {
  private readonly items = new Map<string, { owner: string; value: unknown }>();

  constructor(private readonly isModuleEnabled: (moduleId: string) => boolean) {}

  provide<K extends keyof ServiceMap>(owner: string, name: K, value: ServiceMap[K]): void {
    this.items.set(name as string, { owner, value });
  }

  get<K extends keyof ServiceMap>(name: K): ServiceMap[K] | undefined {
    const item = this.items.get(name as string);
    if (!item || !this.isModuleEnabled(item.owner)) return undefined;
    return item.value as ServiceMap[K];
  }
}
