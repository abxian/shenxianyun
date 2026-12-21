import {
  CheckCircleRounded,
  SpeedRounded,
  StarRounded,
  StarBorderRounded,
} from '@mui/icons-material'
import {
  Box,
  Button,
  CircularProgress,
  Stack,
  ToggleButton,
  Typography,
  TextField,
  MenuItem,
  IconButton,
} from '@mui/material'
import { useRef, useState, useEffect } from 'react'

interface NodeSelectionPanelProps {
  label: string
  nodes: { name: string; delay: number; automatic?: boolean }[]
  selected: string
  timeoutMs: number
  disabled: boolean
  testing: boolean
  onSelect: (name: string) => void
  onTest: () => void
}

export const NodeSelectionPanel = ({
  label,
  nodes,
  selected,
  timeoutMs,
  disabled,
  testing,
  onSelect,
  onTest,
}: NodeSelectionPanelProps) => {
  const key = 'shenxianyun.nodes.'
  function load(name: string): string[] {
    try {
      const v = JSON.parse(localStorage.getItem(key + name) ?? '[]')
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
    } catch {
      return []
    }
  }
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState('original')
  const [single, setSingle] = useState(
    () => localStorage.getItem(key + 'columns') === '1',
  )
  const [stars, setStars] = useState(() => load('favorites'))
  const [recent, setRecent] = useState(() => load('recent'))
  const listRef = useRef<HTMLDivElement>(null)
  const pendingRef = useRef('')
  useEffect(() => {
    if (!selected || pendingRef.current !== selected) return
    pendingRef.current = ''
    const values = [selected, ...recent.filter((n) => n !== selected)].slice(
      0,
      8,
    )
    localStorage.setItem(key + 'recent', JSON.stringify(values))
    queueMicrotask(() => setRecent(values))
  }, [recent, selected])
  const visible = nodes.filter(
    (n) =>
      n.name.toLowerCase().includes(query.trim().toLowerCase()) &&
      (order !== 'favorites' || stars.includes(n.name)) &&
      (order !== 'recent' || recent.includes(n.name)),
  )
  const rank = (delay: number) =>
    delay > 0 && delay < timeoutMs ? delay : Number.MAX_SAFE_INTEGER
  if (order === 'delay')
    visible.sort((a, b) =>
      a.automatic
        ? b.automatic
          ? 0
          : -1
        : b.automatic
          ? 1
          : rank(a.delay) - rank(b.delay),
    )
  if (order === 'recent')
    visible.sort((a, b) => recent.indexOf(a.name) - recent.indexOf(b.name))
  return (
    <Stack spacing={1} sx={{ minWidth: 0, minHeight: 0, flex: 1 }}>
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: 'center', justifyContent: 'space-between' }}
      >
        <Typography
          component="h2"
          sx={{ fontSize: 14, fontWeight: 800, color: '#33406e' }}
        >
          {label}
          <Box
            component="span"
            sx={{ ml: 0.75, fontSize: 12, fontWeight: 500 }}
          >
            {nodes.length} 个
          </Box>
        </Typography>
        <Button
          variant="outlined"
          size="small"
          startIcon={
            testing ? <CircularProgress size={16} /> : <SpeedRounded />
          }
          disabled={disabled || testing || nodes.length === 0}
          onClick={onTest}
          sx={{ flexShrink: 0, whiteSpace: 'nowrap', minHeight: 34 }}
        >
          {testing ? '测试中…' : '测试连通性'}
        </Button>
      </Stack>
      <Stack
        direction="row"
        spacing={0.6}
        sx={{ flexWrap: 'wrap', rowGap: 0.5 }}
      >
        <TextField
          size="small"
          sx={{ flex: '1 1 95px' }}
          placeholder="搜索节点"
          slotProps={{ htmlInput: { 'aria-label': '搜索节点或地区' } }}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <TextField
          select
          size="small"
          value={order}
          onChange={(e) => setOrder(e.target.value)}
          slotProps={{ select: { 'aria-label': '节点排序' } }}
        >
          <MenuItem value="original">原顺序</MenuItem>
          <MenuItem value="delay">低延迟</MenuItem>
          <MenuItem value="favorites">收藏</MenuItem>
          <MenuItem value="recent">最近</MenuItem>
        </TextField>
        <Button
          size="small"
          sx={{ minWidth: 42 }}
          onClick={() => {
            const offset = listRef.current?.scrollTop ?? 0
            localStorage.setItem(key + 'columns', single ? '2' : '1')
            setSingle(!single)
            requestAnimationFrame(() =>
              listRef.current?.scrollTo({ top: offset }),
            )
          }}
        >
          {single ? '双列' : '单列'}
        </Button>
        <Button
          size="small"
          disabled={!selected}
          sx={{ minWidth: 42 }}
          onClick={() => {
            setQuery('')
            setOrder('original')
            requestAnimationFrame(() =>
              listRef.current
                ?.querySelector('[aria-pressed="true"]')
                ?.scrollIntoView({ block: 'nearest' }),
            )
          }}
        >
          当前
        </Button>
      </Stack>
      {nodes.length === 0 ? (
        <Typography sx={{ p: 2, fontSize: 13, color: '#526084' }}>
          暂无可选节点，请更新订阅后重试。
        </Typography>
      ) : (
        <Box
          ref={listRef}
          role="group"
          aria-label={label}
          sx={{
            display: 'grid',
            gridTemplateColumns: single
              ? '1fr'
              : 'repeat(auto-fit, minmax(min(100%, max(138px, calc(50% - 4px))), 1fr))',
            gap: 1,
            flex: 1,
            minHeight: 156,
            maxHeight: 'max(180px, calc(100vh - 280px))',
            alignContent: 'start',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            p: 0.4,
            scrollbarWidth: 'thin',
          }}
        >
          {visible.length === 0 && (
            <Typography sx={{ gridColumn: '1/-1', fontSize: 13 }}>
              暂无匹配节点，试试清空搜索或切回原顺序。
            </Typography>
          )}
          {visible.map((node) => {
            const active = selected === node.name
            const checking = testing || node.delay === -2
            const timeout = node.delay === 0 || node.delay >= timeoutMs
            const available = node.delay > 0 && !timeout
            const latency = checking
              ? '测试中…'
              : timeout
                ? '超时'
                : available
                  ? `${node.delay} ms`
                  : '未测试'
            return (
              <Box
                key={node.name}
                sx={{ position: 'relative', display: 'flex', minWidth: 0 }}
              >
                <ToggleButton
                  value={node.name}
                  selected={active}
                  disabled={disabled}
                  onClick={() => {
                    if (!active) {
                      pendingRef.current = node.name
                      onSelect(node.name)
                    }
                  }}
                  aria-label={`${node.name}，${latency}`}
                  title={node.name}
                  sx={{
                    minWidth: 0,
                    minHeight: 68,
                    p: 1.1,
                    pr: 3.8,
                    width: '100%',
                    borderRadius: '12px',
                    textTransform: 'none',
                    textAlign: 'left',
                    justifyContent: 'stretch',
                    alignItems: 'flex-start',
                    borderColor: 'rgba(80,100,160,.16)',
                    bgcolor: 'rgba(255,255,255,.55)',
                    '&:hover': { bgcolor: 'rgba(255,255,255,.86)' },
                    '&.Mui-selected': {
                      bgcolor: 'rgba(95,123,240,.13)',
                      borderColor: '#5f7bf0',
                      boxShadow: 'inset 0 0 0 1px #5f7bf0',
                    },
                    '&.Mui-selected:hover': { bgcolor: 'rgba(95,123,240,.2)' },
                    '&.Mui-focusVisible': {
                      outline: '2px solid #4356c4',
                      outlineOffset: 1,
                    },
                  }}
                >
                  <Stack spacing={0.5} sx={{ width: '100%', minWidth: 0 }}>
                    <Stack
                      direction="row"
                      spacing={0.5}
                      sx={{ alignItems: 'start' }}
                    >
                      <Typography
                        component="span"
                        sx={{
                          flex: 1,
                          minWidth: 0,
                          color: '#33406e',
                          fontSize: 13,
                          fontWeight: active ? 800 : 600,
                          lineHeight: 1.4,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {node.name}
                      </Typography>
                      {active && (
                        <CheckCircleRounded
                          sx={{ fontSize: 17, color: '#526de3', flexShrink: 0 }}
                        />
                      )}
                    </Stack>
                    <Typography
                      component="span"
                      sx={{
                        fontSize: 11.5,
                        lineHeight: 1.4,
                        color: checking
                          ? '#526084'
                          : timeout
                            ? '#b4464a'
                            : available
                              ? '#19734e'
                              : '#627092',
                        fontWeight: 600,
                      }}
                    >
                      {active ? '已选择 · ' : ''}
                      {node.automatic && !checking ? '自动切换 · ' : ''}
                      {latency}
                    </Typography>
                  </Stack>
                </ToggleButton>
                <IconButton
                  size="small"
                  aria-label={
                    (stars.includes(node.name) ? '取消收藏' : '收藏') +
                    node.name
                  }
                  sx={{ position: 'absolute', right: 0, top: 3 }}
                  onClick={() => {
                    const next = stars.includes(node.name)
                      ? stars.filter((n) => n !== node.name)
                      : [...stars, node.name]
                    localStorage.setItem(
                      key + 'favorites',
                      JSON.stringify(next),
                    )
                    setStars(next)
                  }}
                >
                  {stars.includes(node.name) ? (
                    <StarRounded fontSize="small" color="warning" />
                  ) : (
                    <StarBorderRounded fontSize="small" />
                  )}
                </IconButton>
              </Box>
            )
          })}
        </Box>
      )}
    </Stack>
  )
}
