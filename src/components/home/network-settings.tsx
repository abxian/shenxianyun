import {
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { fetch as tauriFetch } from '@tauri-apps/plugin-http'
import { useLockFn } from 'ahooks'
import { useState } from 'react'

const modes = [
  ['smart', '智能推荐', '按订阅分流，为国内应用和局域网补充本地解析。'],
  [
    'secure',
    '增强防污染',
    '优先加密解析。有节点选择组时，默认查询随该组出站。',
  ],
  ['compatible', '兼容模式', '返回真实地址，适合游戏、银行或内网访问异常。'],
  ['profile', '跟随订阅', '保留订阅原有规则与 DNS，继续保护客户端服务入口。'],
  ['custom', '自定义加密 DNS', '使用你的 HTTPS 解析服务，保留现有分域策略。'],
]
export const NetworkSettings = ({
  verge,
  save,
  proxyUrl,
  disabled,
}: {
  verge?: IVergeConfig
  save: (patch: Partial<IVergeConfig>) => Promise<void>
  proxyUrl: string
  disabled: boolean
}) => {
  const [mode, setMode] = useState(verge?.network_dns_mode ?? 'smart')
  const [server, setServer] = useState(verge?.network_doh ?? '')
  const [ipv4, setIpv4] = useState(verge?.network_ipv4_only ?? false)
  const [capture, setCapture] = useState(verge?.network_capture ?? 'auto')
  const [domain, setDomain] = useState('')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const apply = useLockFn(async () => {
    if (mode === 'custom') {
      try {
        const u = new URL(server.trim())
        if (
          u.protocol !== 'https:' ||
          u.username ||
          u.password ||
          u.hash ||
          u.search ||
          u.pathname === '/'
        )
          throw Error()
      } catch {
        setMessage('请输入不含凭据、参数的 HTTPS DNS 地址')
        return
      }
    }
    setPending(true)
    try {
      await save({
        network_dns_mode: mode,
        network_ipv4_only: ipv4,
        network_capture: capture,
        network_doh: mode === 'custom' ? server.trim() : '',
        enable_dns_settings: false,
      })
      setMessage('已应用，原始订阅保持不变')
    } catch {
      setMessage('设置未能应用，请检查地址或恢复推荐设置')
    } finally {
      setPending(false)
    }
  })
  const test = useLockFn(async () => {
    const host = domain
      .trim()
      .replace(/^https:\/\//i, '')
      .split('/')[0]
      .toLowerCase()
    if (
      !/^([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/.test(host) ||
      /\.(local|lan)$/.test(host)
    ) {
      setMessage('请输入公网域名')
      return
    }
    if (!proxyUrl) {
      setMessage('请先启动代理')
      return
    }
    setPending(true)
    setMessage('正在通过当前核心检测…')
    const c = new AbortController()
    const timer = setTimeout(() => c.abort(), 10000)
    const start = performance.now()
    try {
      const res = await tauriFetch('https://' + host + '/', {
        method: 'HEAD',
        signal: c.signal,
        maxRedirections: 0,
        proxy: { all: proxyUrl },
      })
      const hint = [403, 429].includes(res.status)
        ? ' · 网站限制访问，可尝试换节点'
        : res.status >= 500
          ? ' · 服务响应异常'
          : ''
      setMessage(
        'HTTPS 已响应 · ' +
          Math.round(performance.now() - start) +
          ' ms · HTTP ' +
          res.status +
          hint,
      )
    } catch (e) {
      const error = String(e)
      setMessage(
        /dns|resolve|lookup/i.test(error)
          ? '域名解析失败，请检查拼写或尝试增强防污染'
          : /certificate|tls|ssl/i.test(error)
            ? '加密连接失败，请检查时间和证书'
            : '连接未完成，请检查节点或尝试兼容模式',
      )
    } finally {
      clearTimeout(timer)
      setPending(false)
    }
  })
  return (
    <Paper elevation={0} sx={{ p: 1.5, borderRadius: '14px' }}>
      <Stack spacing={1.25}>
        <Typography sx={{ fontWeight: 800 }}>网络与 DNS</Typography>
        {verge?.enable_dns_settings && (
          <Typography variant="caption">
            当前沿用旧版 DNS 覆写。保存后切换到新策略，旧文件保留。
          </Typography>
        )}
        <TextField
          select
          size="small"
          label="解析模式"
          value={mode}
          disabled={pending}
          onChange={(e) => setMode(e.target.value)}
          helperText={modes.find((m) => m[0] === mode)?.[2]}
        >
          {modes.map(([key, name]) => (
            <MenuItem key={key} value={key}>
              {name}
            </MenuItem>
          ))}
        </TextField>
        {mode === 'custom' && (
          <TextField
            size="small"
            value={server}
            label="HTTPS DNS 地址"
            placeholder="https://…/dns-query"
            onChange={(e) => setServer(e.target.value)}
          />
        )}
        {mode !== 'profile' && (
          <details>
            <summary style={{ cursor: 'pointer', fontSize: 13 }}>
              高级设置
            </summary>
            <FormControlLabel
              control={
                <Checkbox
                  checked={ipv4}
                  onChange={(e) => setIpv4(e.target.checked)}
                />
              }
              label="仅解析 IPv4（IPv6 异常时使用）"
            />
            <TextField
              fullWidth
              size="small"
              select
              label="TUN 接管普通 DNS"
              value={capture}
              onChange={(e) => setCapture(e.target.value)}
            >
              <MenuItem value="auto">自动（优先保留订阅）</MenuItem>
              <MenuItem value="on">开启</MenuItem>
              <MenuItem value="off">关闭</MenuItem>
            </TextField>
          </details>
        )}
        <Stack direction="row" spacing={1}>
          <Button
            size="small"
            disabled={pending || disabled}
            variant="contained"
            onClick={apply}
          >
            保存并应用
          </Button>
          <Button
            disabled={pending}
            size="small"
            onClick={() => {
              setMode('smart')
              setIpv4(false)
              setCapture('auto')
              setServer('')
              setMessage('点击保存应用推荐设置')
            }}
          >
            恢复推荐
          </Button>
        </Stack>
        <Stack direction="row" spacing={1}>
          <TextField
            fullWidth
            size="small"
            label="检测网站域名"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
          />
          <Button
            disabled={pending || disabled}
            sx={{ whiteSpace: 'nowrap' }}
            onClick={test}
          >
            检测
          </Button>
        </Stack>
        <Typography variant="caption" color="text.secondary">
          只按当前规则访问网站首页，不保存输入。直连规则仍会生效。
        </Typography>
        {message && (
          <Typography role="status" variant="body2">
            {message}
          </Typography>
        )}
      </Stack>
    </Paper>
  )
}
