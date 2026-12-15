import { useState, useRef } from 'react'
import { useNavigate, Outlet } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { accountsApi, budgetsApi, cardsApi, categoriesApi, transactionsApi } from '../api'
import { useLocale } from '../i18n'
import { groupByDay } from '../lib/groupByDay'
import DayGroupComponent from '../components/DayGroup'
import EmptyState from '../components/EmptyState'
import UndoToast from '../components/UndoToast'
import ShortcutsHint from '../components/ShortcutsHint'
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts'
import type { Transaction } from '../types'

type UiFilterType = 'ALL' | 'INCOME' | 'EXPENSE'

function pad(n: number) { return String(n).padStart(2, '0') }

export default function TransactionsPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { t } = useLocale()

  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth())
  const [filterType, setFilterType] = useState<UiFilterType>('ALL')

  // Seleção múltipla para bulk actions
  const [selectedTxIds, setSelectedTxIds] = useState<Set<string>>(new Set())

  function prevMonth() {
    if (month === 0) { setYear(y => y - 1); setMonth(11) }
    else setMonth(m => m - 1)
  }
  function nextMonth() {
    if (month === 11) { setYear(y => y + 1); setMonth(0) }
    else setMonth(m => m + 1)
  }
  function goToday() { setYear(now.getFullYear()); setMonth(now.getMonth()) }

  // Suporte a gestos touch para trocar de mês
  const touchStartX = useRef<number | null>(null)
  const touchStartY = useRef<number | null>(null)

  function handleTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0].clientX
    touchStartY.current = e.touches[0].clientY
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current === null || touchStartY.current === null) return
    const deltaX = e.changedTouches[0].clientX - touchStartX.current
    const deltaY = e.changedTouches[0].clientY - touchStartY.current
    if (Math.abs(deltaX) > 40 && Math.abs(deltaX) > Math.abs(deltaY) * 1.3) {
      if (deltaX < 0) {
        nextMonth()
      } else {
        prevMonth()
      }
    }
    touchStartX.current = null
    touchStartY.current = null
  }

  const lastDay = new Date(year, month + 1, 0).getDate()
  const from = `${year}-${pad(month + 1)}-01`
  const to = `${year}-${pad(month + 1)}-${pad(lastDay)}`
  const txKey = ['transactions', year, month]

  const { data: txs = [] } = useQuery({
    queryKey: txKey,
    queryFn: () => transactionsApi.list(from, to),
  })

  const prevMonthEnd = new Date(year, month, 0)
  const before = `${prevMonthEnd.getFullYear()}-${pad(prevMonthEnd.getMonth() + 1)}-${pad(prevMonthEnd.getDate())}`

  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => accountsApi.list(),
  })
  const { data: cards = [] } = useQuery({
    queryKey: ['cards'],
    queryFn: () => cardsApi.list(),
  })

  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: () => categoriesApi.list(),
  })

  const { data: budgets = [] } = useQuery({
    queryKey: ['budgets'],
    queryFn: () => budgetsApi.list(),
  })

  function budgetNameFor(categoryId?: string) {
    if (!categoryId) return undefined
    const matched = budgets.find(b => {
      if (b.isActive === false) return false
      if (b.categoryId === categoryId) return true
      if (b.categoryIds && b.categoryIds.includes(categoryId)) return true
      return false
    })
    return matched?.name
  }

  function categoryNameFor(id?: string) {
    if (!id) return undefined
    for (const category of categories) {
      if (category.id === id) return category.name
      const child = category.children?.find(c => c.id === id)
      if (child) return child.name
    }
    return undefined
  }

  function sourceNameFor(tx: Transaction) {
    if (tx.cardId) {
      const card = cards.find(c => c.id === tx.cardId)
      return card ? `Cartão ${card.name}` : undefined
    }
    return accounts.find(a => a.id === tx.accountId)?.name
  }

  function detailFor(tx: Transaction) {
    if (tx.isTransfer && (tx.fromAccountId || tx.toAccountId)) {
      const fromName = accounts.find(a => a.id === tx.fromAccountId)?.name || 'Conta Origem'
      const toName = accounts.find(a => a.id === tx.toAccountId)?.name || 'Conta Destino'
      return `${fromName} → ${toName}`
    }
    const catName = categoryNameFor(tx.categoryId)
    const budName = budgetNameFor(tx.categoryId)
    const srcName = sourceNameFor(tx)

    return [catName, budName, srcName].filter(Boolean).join(' · ')
  }

  const { data: priorTxs = [] } = useQuery({
    queryKey: ['transactions-before', before],
    queryFn: () => transactionsApi.list('1970-01-01', before),
  })

  const deleteMutation = useMutation({
    mutationFn: async (tx: Transaction) => {
      if (tx.isTransfer && tx.pairedTxIds && tx.pairedTxIds.length > 0) {
        for (const pid of tx.pairedTxIds) {
          await transactionsApi.remove({ id: pid, isRecurring: tx.isRecurring })
        }
        return
      }
      return transactionsApi.remove(tx)
    },
    onMutate: async ({ id, isRecurring, pairedTxIds }) => {
      await qc.cancelQueries({ queryKey: txKey })
      const previous = qc.getQueryData<Transaction[]>(txKey)
      const idsToRemove = new Set(pairedTxIds || [id])
      const deleted = previous?.find(tx => idsToRemove.has(tx.id))
      qc.setQueryData<Transaction[]>(txKey, (old = []) => old.filter(tx => !idsToRemove.has(tx.id)))
      if (deleted && !isRecurring) setUndoState({ id, label: deleted.description || 'Transação' })
      return { previous }
    },
    onError: (_err, _tx, ctx) => {
      if (ctx?.previous) qc.setQueryData(txKey, ctx.previous)
    },
    onSettled: () => {
      // A recorrência some também dos meses seguintes.
      qc.invalidateQueries({ queryKey: ['transactions'] })
      qc.invalidateQueries({ queryKey: ['transactions-all-months'] })
      qc.invalidateQueries({ queryKey: ['transactions-before'] })
    },
  })

  const restoreMutation = useMutation({
    mutationFn: (id: string) => transactionsApi.restore(id),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: txKey })
      qc.invalidateQueries({ queryKey: ['transactions-all-months'] })
      qc.invalidateQueries({ queryKey: ['transactions-before'] })
    },
  })

  // Bulk Actions
  async function handleBulkDelete() {
    if (selectedTxIds.size === 0) return
    const selected = txs.filter(tx => selectedTxIds.has(tx.id))
    const recurringNote = selected.some(tx => tx.isRecurring) ? ' As recorrentes serão excluídas junto com as próximas.' : ''
    if (!confirm(`Deseja excluir as ${selectedTxIds.size} transações selecionadas?${recurringNote}`)) return
    for (const tx of selected) {
      await transactionsApi.remove(tx).catch(() => {})
    }
    setSelectedTxIds(new Set())
    qc.invalidateQueries({ queryKey: ['transactions'] })
    qc.invalidateQueries({ queryKey: ['transactions-all-months'] })
    qc.invalidateQueries({ queryKey: ['transactions-before'] })
  }

  const [undoState, setUndoState] = useState<{ id: string; label: string } | null>(null)

  useKeyboardShortcuts({
    onNewTransaction: () => {
      navigate('/app/new')
    },
    onToggleFilter: () => {
      setFilterType(current => {
        if (current === 'ALL') return 'INCOME'
        if (current === 'INCOME') return 'EXPENSE'
        return 'ALL'
      })
    },
  })

  function handleEdit(t: Transaction) {
    navigate(`/app/new?edit=${t.id}`)
  }

  function handleUndo() {
    if (!undoState) return
    restoreMutation.mutate(undoState.id)
    setUndoState(null)
  }

  const initialAccountsBalance = accounts.reduce((sum, a) => sum + (a.initialBalance || 0), 0)
  const openingBalance = initialAccountsBalance + priorTxs.reduce(
    (sum, t) => (t.status === 'CANCELED' || t.kind === 'CREDIT') ? sum : sum + (t.type === 'INCOME' ? t.amount : -t.amount),
    0
  )

  // Agrupa e consolida as pernas de transferência com o mesmo transferId em uma única linha para exibição limpa
  const processedTxs = (() => {
    const transfersById = new Map<string, Transaction[]>()
    const others: Transaction[] = []

    for (const t of txs) {
      if (t.isTransfer && t.transferId) {
        const list = transfersById.get(t.transferId) || []
        list.push(t)
        transfersById.set(t.transferId, list)
      } else {
        others.push(t)
      }
    }

    const collapsed: Transaction[] = [...others]
    for (const [, legs] of transfersById) {
      const outLeg = legs.find(l => l.type === 'EXPENSE')
      const inLeg = legs.find(l => l.type === 'INCOME')
      const rep = { ...(outLeg || inLeg || legs[0]) }
      rep.fromAccountId = outLeg?.accountId
      rep.toAccountId = inLeg?.accountId
      rep.pairedTxIds = legs.map(l => l.id)
      const desc = rep.description || ''
      if (desc.includes('Transferência para ') || desc.includes('Transferência de ')) {
        const parts = desc.split(' · ')
        rep.description = parts.length > 1 ? `Transferência · ${parts[1]}` : 'Transferência'
      }
      collapsed.push(rep)
    }

    return collapsed
  })()

  const groups = groupByDay(processedTxs, year, month, openingBalance)
  // Só aparecem os dias com lançamento visível no filtro atual; novos lançamentos entram pelo botão flutuante.
  const visibleGroups = groups.filter(g =>
    g.transactions.some(tx =>
      filterType === 'ALL' ? true :
      filterType === 'INCOME' ? tx.type === 'INCOME' :
      tx.type !== 'INCOME'
    )
  )
  const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`

  return (
    <>
      <div className="tx-page">
        {/* Barra Superior Centralizada: Navegação de Mês */}
        <div
          className="tx-header-toolbar centralized"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div className="month-nav">
            <button className="today-chip" onClick={goToday} title="Ir para o dia de hoje">
              Hoje
            </button>
            <button className="month-arrow" onClick={prevMonth} title="Mês anterior">‹</button>
            <span className="month-label">{t.months[month]} <span className="month-year-badge">{year}</span></span>
            <button className="month-arrow" onClick={nextMonth} title="Próximo mês">›</button>
          </div>
        </div>

        {/* Barra de Ações em Lote (Bulk Actions) */}
        {selectedTxIds.size > 0 && (
          <div
            style={{
              padding: '0.6rem 1rem',
              background: 'var(--bg-subtle, #f8fafc)',
              border: '1px solid var(--border-color, #e2e8f0)',
              borderRadius: '8px',
              marginBottom: '0.75rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>
              {selectedTxIds.size} lançamento(s) selecionado(s)
            </span>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn-action-sm btn-action-danger"
                onClick={handleBulkDelete}
              >
                Excluir em Lote
              </button>
              <button
                type="button"
                className="btn-action-sm btn-action-ghost"
                onClick={() => setSelectedTxIds(new Set())}
              >
                Desmarcar
              </button>
            </div>
          </div>
        )}

        <div className="tx-table-scroll-container">
          <div className="tx-table-inner">
            <div className="tx-table-header">
              <select
                className="type-filter-select"
                value={filterType}
                onChange={e => setFilterType(e.target.value as UiFilterType)}
                aria-label="Filtrar lançamentos"
              >
                <option value="ALL">{t.filter.all}</option>
                <option value="INCOME">{t.filter.income}</option>
                <option value="EXPENSE">{t.filter.expense}</option>
              </select>
            </div>

            {visibleGroups.map(g => (
              <DayGroupComponent
                key={g.dateStr}
                group={g}
                filterType={filterType}
                isToday={g.dateStr === todayStr}
                detailFor={detailFor}
                selectedTxIds={selectedTxIds}
                onToggleSelectTx={id => {
                  setSelectedTxIds(prev => {
                    const next = new Set(prev)
                    if (next.has(id)) next.delete(id)
                    else next.add(id)
                    return next
                  })
                }}
                onAdd={(date, kind) => navigate(`/app/new?date=${date}${kind ? `&kind=${kind}` : ''}`)}
                onDelete={tx => deleteMutation.mutate(tx)}
                onEdit={handleEdit}
              />
            ))}
            {visibleGroups.length === 0 && (
              <EmptyState
                title={t.emptyState.title}
                hint={t.emptyState.hint}
                action={{
                  label: `+ ${t.modal.title}`,
                  onClick: () => navigate('/app/new'),
                }}
              />
            )}
          </div>
        </div>

        <button
          type="button"
          className="fab-add"
          onClick={() => navigate('/app/new')}
          aria-label="Novo lançamento"
          title="Novo lançamento (Atalho: N)"
        >
          +
        </button>
      </div>

      {undoState && (
        <UndoToast
          message={`"${undoState.label}" removida`}
          onUndo={handleUndo}
          onDismiss={() => setUndoState(null)}
        />
      )}
      <ShortcutsHint />
      <Outlet />
    </>
  )
}
