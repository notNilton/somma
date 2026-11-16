import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { budgetsApi, categoriesApi, transactionsApi } from '../api'
import type { Budget, CreateBudgetInput } from '../types'
import { formatMoney } from '../lib/format'
import GoalsSection from '../components/GoalsSection'

function pad(n: number) { return String(n).padStart(2, '0') }

export default function BudgetsPage() {
  const qc = useQueryClient()
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth()

  const lastDay = new Date(year, month + 1, 0).getDate()
  const from = `${year}-${pad(month + 1)}-01`
  const to = `${year}-${pad(month + 1)}-${pad(lastDay)}`

  // Formulário inline de criação/edição de envelope
  const [openNew, setOpenNew] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([])
  const [allocatedAmount, setAllocatedAmount] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')

  const { data: txs = [] } = useQuery({
    queryKey: ['transactions', year, month],
    queryFn: () => transactionsApi.list(from, to),
  })

  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: () => categoriesApi.list(),
  })

  const { data: budgets = [], isLoading } = useQuery({
    queryKey: ['budgets'],
    queryFn: () => budgetsApi.list(),
  })

  // Despesas reais do mês: exclui transferências internas entre contas e pagamentos de fatura (que já são cobertos pelas compras individuais)
  const realExpense = txs
    .filter(t => t.type === 'EXPENSE' && t.status !== 'CANCELED' && !t.isTransfer && !t.isInvoicePayment)
    .reduce((acc, t) => acc + t.amount, 0)

  const totalAllocated = budgets.reduce((acc, b) => acc + b.allocatedAmount, 0)
  const totalSpentInBudgets = budgets.reduce((acc, b) => acc + b.spent, 0)
  const totalRemaining = totalAllocated - totalSpentInBudgets

  const createMutation = useMutation({
    mutationFn: (input: CreateBudgetInput) => budgetsApi.create(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['budgets'] })
      resetForm()
    },
    onError: (err: Error) => setError(err.message),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<CreateBudgetInput> }) =>
      budgetsApi.update(id, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['budgets'] })
      resetForm()
    },
    onError: (err: Error) => setError(err.message),
  })

  const removeMutation = useMutation({
    mutationFn: (id: string) => budgetsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['budgets'] }),
  })

  function resetForm() {
    setName('')
    setSelectedCategoryIds([])
    setAllocatedAmount('')
    setNotes('')
    setError('')
    setOpenNew(false)
    setEditingId(null)
  }

  function handleStartEdit(b: Budget) {
    setEditingId(b.id)
    setName(b.name)
    const catIds = b.categoryIds && b.categoryIds.length > 0
      ? b.categoryIds
      : b.categoryId
      ? [b.categoryId]
      : []
    setSelectedCategoryIds(catIds)
    setAllocatedAmount(String(b.allocatedAmount))
    setNotes(b.notes ?? '')
    setOpenNew(true)
  }

  function toggleCategory(catId: string) {
    setSelectedCategoryIds(prev =>
      prev.includes(catId) ? prev.filter(id => id !== catId) : [...prev, catId]
    )
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      setError('Nome do orçamento é obrigatório')
      return
    }
    const amt = parseFloat(allocatedAmount)
    if (isNaN(amt) || amt < 0) {
      setError('Valor alocado deve ser maior ou igual a zero')
      return
    }

    const payload: CreateBudgetInput = {
      name: name.trim(),
      categoryIds: selectedCategoryIds,
      categoryId: selectedCategoryIds.length > 0 ? selectedCategoryIds[0] : null,
      allocatedAmount: amt,
      notes: notes.trim() || undefined,
    }

    if (editingId) {
      updateMutation.mutate({ id: editingId, input: payload })
    } else {
      createMutation.mutate(payload)
    }
  }

  function getCategoryNames(b: Budget): string[] {
    const ids = b.categoryIds && b.categoryIds.length > 0
      ? b.categoryIds
      : b.categoryId
      ? [b.categoryId]
      : []

    const names: string[] = []
    for (const id of ids) {
      for (const c of categories) {
        if (c.id === id) {
          names.push(c.name)
          break
        }
        const child = c.children?.find(ch => ch.id === id)
        if (child) {
          names.push(child.name)
          break
        }
      }
    }
    return names
  }

  return (
    <div className="config-page acc-page">
      <div className="proj-head">
        <h2 className="config-title">Orçamentos & Limites</h2>
        <div className="proj-actions">
          {!openNew && (
            <button
              type="button"
              className="btn-action-sm"
              onClick={() => { resetForm(); setOpenNew(true) }}
            >
              + Novo Envelope
            </button>
          )}
        </div>
      </div>

      {/* Faixa de Totais e Resumo (acc-summary minimalista) */}
      <section className="acc-summary">
        <div className="acc-summary-total">
          <span className="acc-summary-label">Teto Orçado no Mês</span>
          <strong className="acc-num">{formatMoney(totalAllocated)}</strong>
          <span className="acc-summary-hint">
            {budgets.length} {budgets.length === 1 ? 'envelope' : 'envelopes'}
          </span>
        </div>
        <div className="acc-summary-item">
          <span className="acc-summary-label">Consumo Real</span>
          <strong className="acc-num" style={{ color: totalSpentInBudgets > totalAllocated ? '#b91c1c' : 'inherit' }}>
            {formatMoney(totalSpentInBudgets)}
          </strong>
          <span className="acc-summary-hint">
            {totalAllocated > 0 ? `${((totalSpentInBudgets / totalAllocated) * 100).toFixed(0)}% do teto` : 'sem teto'}
          </span>
        </div>
        <div className="acc-summary-item">
          <span className="acc-summary-label">Saldo Disponível</span>
          <strong className={`acc-num${totalRemaining < 0 ? ' proj-neg' : ''}`}>
            {formatMoney(totalRemaining)}
          </strong>
          <span className="acc-summary-hint">
            {totalRemaining >= 0 ? 'dentro do planejado' : 'ultrapassado'}
          </span>
        </div>
        <div className="acc-summary-item">
          <span className="acc-summary-label">Total Despesas Mês</span>
          <strong className="acc-num">{formatMoney(realExpense)}</strong>
          <span className="acc-summary-hint">saídas reais (sem transf/fatura)</span>
        </div>
      </section>

      {/* Formulário Reto Minimalista */}
      {openNew && (
        <form className="config-pwd-form" onSubmit={handleSubmit} style={{ marginTop: '1rem', marginBottom: '1rem' }}>
          <h4>{editingId ? 'Editar Envelope' : 'Criar Envelope de Orçamento'}</h4>
          {error && <div className="config-form-error">{error}</div>}

          <div className="budget-form-grid">
            <label className="budget-field">
              <span className="budget-field-label">Nome do Envelope</span>
              <input
                className="config-inline-input"
                placeholder="Ex: Alimentação, Restaurantes, Combustível"
                value={name}
                onChange={e => setName(e.target.value)}
                required
                autoFocus
              />
            </label>

            <label className="budget-field">
              <span className="budget-field-label">Limite Mensal (R$)</span>
              <input
                className="config-inline-input"
                type="number"
                step="0.01"
                placeholder="900.00"
                value={allocatedAmount}
                onChange={e => setAllocatedAmount(e.target.value)}
                required
              />
            </label>
          </div>

          <label className="budget-field" style={{ marginBottom: '0.75rem' }}>
            <span className="budget-field-label">Observações (opcional)</span>
            <input
              className="config-inline-input"
              placeholder="Ex: Limite rigoroso do mês"
              value={notes}
              onChange={e => setNotes(e.target.value)}
            />
          </label>

          {/* Seleção de Múltiplas Categorias Vinculadas */}
          <div className="budget-field" style={{ marginBottom: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <span className="budget-field-label" style={{ margin: 0 }}>
                Categorias Vinculadas ({selectedCategoryIds.length} selecionada{selectedCategoryIds.length === 1 ? '' : 's'})
              </span>
              {selectedCategoryIds.length > 0 && (
                <button
                  type="button"
                  className="btn-action-sm btn-action-ghost"
                  style={{ padding: '0 0.35rem', fontSize: '0.75rem' }}
                  onClick={() => setSelectedCategoryIds([])}
                >
                  Limpar todas
                </button>
              )}
            </div>
            <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Selecione uma ou mais categorias cujos lançamentos consumirão este limite:
            </p>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                gap: '0.4rem',
                maxHeight: '190px',
                overflowY: 'auto',
                padding: '0.5rem',
                border: '1px solid var(--border)',
                background: '#ffffff',
              }}
            >
              {categories.map(c => {
                const isChecked = selectedCategoryIds.includes(c.id)
                return (
                  <label
                    key={c.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      fontSize: '0.8125rem',
                      cursor: 'pointer',
                      padding: '0.2rem 0.35rem',
                      background: isChecked ? '#f5f5f5' : 'transparent',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleCategory(c.id)}
                      style={{ margin: 0 }}
                    />
                    <span>{c.name}</span>
                  </label>
                )
              })}
            </div>
          </div>

          <div className="config-form-actions">
            <button type="button" className="btn-action-sm btn-action-ghost" onClick={resetForm}>
              Cancelar
            </button>
            <button type="submit" className="btn-action-sm" disabled={createMutation.isPending || updateMutation.isPending}>
              {editingId ? 'Salvar Envelope' : 'Cadastrar Envelope'}
            </button>
          </div>
        </form>
      )}

      {/* Lista Minimalista de Envelopes (Estilo Linha/Tabela da Página Principal e Contas) */}
      <section className="config-section" style={{ marginTop: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
          <h3 className="config-section-title">Envelopes do Mês Corrente</h3>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Atualização em tempo real conforme lançamentos
          </span>
        </div>

        {isLoading ? (
          <p className="proj-empty">Carregando envelopes...</p>
        ) : budgets.length === 0 ? (
          <p className="proj-empty">Nenhum envelope configurado. Crie um limite acima para rastrear seus gastos.</p>
        ) : (
          <div className="budget-minimal-list">
            {budgets.map(b => {
              const catNames = getCategoryNames(b)
              const isOver = b.progress >= 100
              const isWarning = b.progress >= 80 && !isOver
              const percentFormatted = Math.min(999, Math.round(b.progress))

              return (
                <div key={b.id} className="budget-row-minimal">
                  <div className="budget-row-minimal-main">
                    <div className="budget-row-minimal-title">
                      <span className="day-tx-kind budget" aria-hidden="true">O</span>
                      <strong className="budget-row-minimal-name">{b.name}</strong>
                      {catNames.map(cn => (
                        <span key={cn} className="day-tx-tag">{cn}</span>
                      ))}
                      {b.notes && <span className="budget-row-minimal-notes">{b.notes}</span>}
                    </div>

                    {/* Barra reta e sutil de consumo */}
                    <div className="budget-minimal-bar-track">
                      <div
                        className={`budget-minimal-bar-fill${isOver ? ' is-over' : isWarning ? ' is-warning' : ''}`}
                        style={{ width: `${Math.min(100, b.progress)}%` }}
                      />
                    </div>
                  </div>

                  {/* Valores numéricos tabulares */}
                  <div className="budget-row-minimal-values">
                    <div className="budget-row-minimal-amt">
                      <span className="acc-num">{formatMoney(b.spent)}</span>
                      <span className="budget-row-minimal-limit">de {formatMoney(b.allocatedAmount)}</span>
                    </div>
                    <div className="budget-row-minimal-sub">
                      <span className={`budget-row-minimal-status${isOver ? ' is-over' : ''}`}>
                        {b.remaining >= 0
                          ? `Resta ${formatMoney(b.remaining)}`
                          : `Excedeu ${formatMoney(Math.abs(b.remaining))}`}
                      </span>
                      <span className="budget-row-minimal-pct">({percentFormatted}%)</span>
                    </div>
                  </div>

                  {/* Ações de Linha */}
                  <div className="budget-row-minimal-actions">
                    <button
                      type="button"
                      className="day-tx-del"
                      title="Editar envelope"
                      onClick={() => handleStartEdit(b)}
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      className="day-tx-del"
                      title="Excluir envelope"
                      onClick={() => {
                        if (confirm(`Excluir o envelope "${b.name}"?`)) removeMutation.mutate(b.id)
                      }}
                    >
                      ×
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Caixinhas & Metas (Estilo Integrado) */}
      <GoalsSection />
    </div>
  )
}
