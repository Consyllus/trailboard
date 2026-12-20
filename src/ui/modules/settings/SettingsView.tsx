import React, { useState } from 'react';
import { OPTIONAL_MODULE_LABELS, type DeepPartial, type HubSettings, type OptionalModuleId } from '../../../shared/settings.js';
import type { GuideDoc, GuideDocId, UpdateInfo } from '../../../shared/snapshot.js';
import { APP_VERSION } from '../../../shared/version.js';
import { Toggle } from '../../core/components.js';
import { useDashboard } from '../../core/context.js';
import { UpdateModal } from '../../core/UpdateModal.js';

const MODULE_HINTS: Record<OptionalModuleId, string> = {
  conversations: '显示本机对话运行状态，可把对话绑定到项目',
  calendar: 'Google 家庭组共享额度的时段预约',
};

const GuideRow: React.FC<{ guide: GuideDoc; onOpen: (uri: string, absPath: string) => void }> = ({ guide, onOpen }) => (
  <button className="doc-row" title={guide.absPath} onClick={() => onOpen(guide.uri, guide.absPath)}>
    <span className="doc-icon">▤</span>
    <span className="mono doc-name">{guide.name}</span>
    <span className="muted small">{guide.label}</span>
    <span className="muted doc-open">↗</span>
  </button>
);

export const SettingsView: React.FC = () => {
  const { snapshot, callTool, refresh, toast, openDoc } = useDashboard();
  const s = snapshot.settings;
  const guides = snapshot.guides || [];
  const guideById = (id: GuideDocId) => guides.find((g) => g.id === id);

  const [memberName, setMemberName] = useState(s.memberName);
  const [projectsRoot, setProjectsRoot] = useState(s.projectsRoot);
  const [url, setUrl] = useState(s.backend.url);
  const [secret, setSecret] = useState(s.backend.secret);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showSteps, setShowSteps] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateModalInfo, setUpdateModalInfo] = useState<UpdateInfo | null>(null);

  const save = async (patch: DeepPartial<HubSettings>, msg?: string) => {
    const res = await callTool<{ ok: boolean }>('app_save_settings', { patch });
    if (res?.ok) {
      if (msg) toast(msg);
      await refresh();
    }
  };

  const testBackend = async () => {
    setTesting(true);
    setTestMsg(null);
    const res = await callTool<any>('app_test_backend', { url: url.trim(), secret: secret.trim() });
    setTesting(false);
    if (!res?.ok) {
      setTestMsg({ ok: false, text: res?.error || '连接失败' });
      return;
    }
    if (!res.projects) {
      setTestMsg({ ok: false, text: '已连通，但脚本是旧版本（不支持项目共享），请把 apps-script/Code.gs 更新为 v2 并重新部署。' });
      return;
    }
    await save({ backend: { url: url.trim(), secret: secret.trim() } });
    setTestMsg({ ok: true, text: `连接成功（${res.latencyMs}ms），已保存` });
  };

  const copyScript = async () => {
    const res = await callTool<{ ok: boolean; content?: string; error?: string }>('app_read_guide', { id: 'script' });
    if (!res?.ok || !res.content) {
      toast(res?.error || '读取脚本失败');
      return;
    }
    try {
      await navigator.clipboard.writeText(res.content);
      toast('已复制 Code.gs 完整代码，可直接粘贴到 script.google.com');
    } catch {
      toast('剪贴板不可用，请点击下方 apps-script/Code.gs 打开后全选复制');
    }
  };

  const checkUpdate = async () => {
    setCheckingUpdate(true);
    const res = await callTool<{ ok?: boolean; update?: UpdateInfo }>('app_check_update', { force: true });
    setCheckingUpdate(false);
    const info = res?.update;
    if (!info) {
      toast('检查更新失败');
      return;
    }
    if (info.error) {
      toast(info.error);
      return;
    }
    if (info.hasUpdate) {
      setUpdateModalInfo(info);
    } else {
      toast(`当前已是最新版本 v${info.currentVersion}`);
    }
    await refresh();
  };

  const backendGuides = [guideById('deploy'), guideById('script')].filter(Boolean) as GuideDoc[];
  const generalGuides = [guideById('readme'), guideById('skill')].filter(Boolean) as GuideDoc[];
  const devEnabled = Boolean(s.developer.enabled);

  return (
    <div className="stack settings">
      <section className="card">
        <div className="section-head">我的信息</div>
        <label className="field">
          <span className="field-label">昵称（留空时，Agent 写入时间线自动显示为本机名·Agent）</span>
          <div className="row gap">
            <input
              className="input"
              value={memberName}
              placeholder="留空默认使用本机名"
              onChange={(e) => setMemberName(e.target.value)}
            />
            <button
              className="btn"
              disabled={memberName.trim() === s.memberName}
              onClick={() => save({ memberName: memberName.trim() }, '已保存')}
            >
              保存
            </button>
          </div>
        </label>
        <label className="field">
          <span className="field-label">看板目录（新想法的文档默认放在这里）</span>
          <div className="row gap">
            <input className="input mono" value={projectsRoot} onChange={(e) => setProjectsRoot(e.target.value)} />
            <button className="btn" disabled={!projectsRoot.trim() || projectsRoot === s.projectsRoot} onClick={() => save({ projectsRoot: projectsRoot.trim() }, '已保存')}>
              保存
            </button>
          </div>
        </label>
      </section>

      <section className="card">
        <div className="section-head">外观</div>
        <Toggle
          label="禁用卡片文字选中"
          hint="开启后卡片内不可划选文字，只保留点击跳转与长按拖拽"
          checked={Boolean(s.appearance?.disableCardSelection)}
          onChange={(v) => save({ appearance: { disableCardSelection: v } }, v ? '已禁用卡片文字选中' : '已恢复卡片文字选中')}
        />
      </section>

      <section className="card">
        <div className="section-head">功能模块</div>
        {(Object.keys(OPTIONAL_MODULE_LABELS) as OptionalModuleId[]).map((id) => (
          <Toggle
            key={id}
            label={
              <span className="toggle-label">
                <span>{OPTIONAL_MODULE_LABELS[id]}</span>
                <span
                  className="tag exp"
                  data-tip="该功能未经测试，可能存在问题"
                  title="该功能未经测试，可能存在问题"
                  onClick={(e) => e.preventDefault()}
                >
                  实验性
                </span>
              </span>
            }
            hint={MODULE_HINTS[id]}
            checked={s.modules[id]}
            onChange={(v) => save({ modules: { [id]: v } }, `${OPTIONAL_MODULE_LABELS[id]}已${v ? '开启' : '关闭'}`)}
          />
        ))}
        {s.modules.calendar && (
          <Toggle
            label="日历同步到 Google（使用开发者选项里的协作后端）"
            hint="关闭时为本地预览"
            checked={s.calendar.syncMode === 'apps-script'}
            onChange={(v) => save({ calendar: { syncMode: v ? 'apps-script' : 'local' } })}
          />
        )}
      </section>

      <section className="card">
        <Toggle
          label="开发者选项"
          hint="协作后端部署、手动编辑时间线与轮询间隔"
          checked={devEnabled}
          onChange={(v) => save({ developer: { enabled: v } })}
        />

        {devEnabled && (
          <div className="dev-body">
            <Toggle
              label="手动编辑时间线"
              hint="默认关闭：时间线由 Agent 维护。开启后卡片和详情页会出现输入框"
              checked={s.developer.manualTimeline}
              onChange={(v) => save({ developer: { manualTimeline: v } })}
            />
            <label className="field">
              <span className="field-label">自动刷新间隔（秒）</span>
              <input
                className="input mono narrow"
                type="number"
                min={5}
                max={300}
                defaultValue={s.autoRefreshSeconds}
                onBlur={(e) => {
                  const v = Math.max(5, Math.min(300, Number(e.target.value) || 15));
                  if (v !== s.autoRefreshSeconds) void save({ autoRefreshSeconds: v });
                }}
              />
            </label>

            <div className="dev-sub">
              <div className="section-head">
                <span>协作后端</span>
                <span className={`tag ${s.backend.url && s.backend.secret ? '' : 'warn'}`}>
                  {s.backend.url && s.backend.secret ? '已配置' : '未配置'}
                </span>
              </div>
              <p className="muted small">
                分享项目需要部署一次免费 Google Apps Script 后端（表格存时间线、Drive 存 md 文档）。只加入朋友的项目不需要配置。
              </p>
              <label className="field">
                <span className="field-label">Apps Script 地址（/exec 结尾）</span>
                <input
                  className="input mono"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/…/exec"
                />
              </label>
              <label className="field">
                <span className="field-label">主密钥（与 Code.gs 中 OWNER_SECRET 一致）</span>
                <input className="input mono" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} />
              </label>
              <div className="row gap settings-actions">
                <button className="btn primary" disabled={testing || !url.trim() || !secret.trim()} onClick={testBackend}>
                  {testing ? '测试中…' : '测试并保存'}
                </button>
                <button className="btn" onClick={copyScript}>
                  复制 Code.gs
                </button>
              </div>
              {testMsg && <div className={`notice ${testMsg.ok ? 'ok' : ''}`}>{testMsg.text}</div>}

              {backendGuides.length > 0 && (
                <div className="settings-docs">
                  <div className="doc-list">
                    {backendGuides.map((g) => (
                      <GuideRow key={g.id} guide={g} onOpen={openDoc} />
                    ))}
                  </div>
                </div>
              )}

              <div className="settings-guide">
                <button className="link-btn muted small" onClick={() => setShowSteps((v) => !v)}>
                  {showSteps ? '▾ 收起 4 步快速部署说明' : '▸ 查看 4 步快速部署说明'}
                </button>
                {showSteps && (
                  <ol className="guide-steps muted small">
                    <li>打开 <span className="mono">script.google.com</span> 新建项目，点上方「复制 Code.gs」粘贴全部代码。</li>
                    <li>把顶部 <span className="mono">OWNER_SECRET</span> 改成你自己的主密钥（不要发给朋友）；表格和 Drive 目录留空会自动创建。</li>
                    <li>右上角「部署 → 新建部署 → Web 应用」：执行身份选「我」、谁可以访问选「任何人」，授权后复制 <span className="mono">/exec</span> 地址。</li>
                    <li>把地址和主密钥填入上方并点「测试并保存」，回到看板点项目菜单「分享给朋友」生成独立邀请码即可。</li>
                  </ol>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="card">
        <div className="section-head">
          <span>文档与版本</span>
          <span className="mono muted small">v{snapshot.update?.currentVersion || APP_VERSION}</span>
        </div>
        {generalGuides.length > 0 && (
          <div className="doc-list">
            {generalGuides.map((g) => (
              <GuideRow key={g.id} guide={g} onOpen={openDoc} />
            ))}
          </div>
        )}
        <div className="row gap settings-actions">
          <button className="btn" disabled={checkingUpdate} onClick={checkUpdate}>
            {checkingUpdate ? '检查中…' : '检查更新'}
          </button>
          {snapshot.update?.hasUpdate && snapshot.update.latestVersion && (
            <button className="btn primary" onClick={() => setUpdateModalInfo(snapshot.update!)}>
              更新到 v{snapshot.update.latestVersion}
            </button>
          )}
        </div>
      </section>
      {updateModalInfo && <UpdateModal info={updateModalInfo} onClose={() => setUpdateModalInfo(null)} />}
    </div>
  );
};
