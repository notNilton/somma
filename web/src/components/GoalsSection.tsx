import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { goalsApi } from '../api'
import type { Goal, CreateGoalInput } from '../types'
import { formatMoney } from '../lib/format'

export default function GoalsSection() {
  const qc = useQueryClient()
  const [openNew, setOpenNew] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [targetAmount, setTargetAmount] = useState('')
  const [description, setDescription] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [color, setColor] = useState('#10b981')
  const [error, setError] = useState('')

  const { data: goals = [], isLoading } = useQuery({
    queryKey: ['goals'],
    queryFn: () => goalsApi.list(),
  })

  const createMutation = useMutation({
    mutationFn: (input: CreateGoalInput) => goalsApi.create(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['goals'] })
      resetForm()
    },
    onError: (err: Error) => setError(err.message),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<CreateGoalInput> }) =>
      goalsApi.update(id, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['goals'] })
      resetForm()
    },
    onError: (err: Error) => setError(err.message),
  })

  const removeMutation = useMutation({
    mutationFn: (id: string) => goalsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['goals'] }),
  })

  function resetForm() {
    setName('')
    setTargetAmount('')
    setDescription('')
    setTargetDate('')
    setColor('#10b981')
    setError('')
    setOpenNew(false)
    setEditingId(null)
  }

  function handleStartEdit(g: Goal) {
    setEditingId(g.id)
    setName(g.name)
    setTargetAmount(String(g.targetAmount))
    setDescription(g.description ?? '')
    setTargetDate(g.targetDate ?? '')
    setColor(g.color || '#10b981')
    setOpenNew(true)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      setError('Nome da meta é obrigatório')
      return
    }
    const amt = parseFloat(targetAmount)
    if (isNaN(amt) || amt <= 0) {
      setError('Valor alvo deve ser maior que zero')
      return
    }

    if (editingId) {
      updateMutation.mutate({
        id: editingId,
        input: {
          name: name.trim(),
          targetAmount: amt,
          description: description.trim() || undefined,
          targetDate: targetDate || undefined,
          color,
        },
      })
    } else {
      createMutation.mutate({
        name: name.trim(),
        targetAmount: amt,
        description: description.trim() || undefined,
        targetDate: targetDate || undefined,
        color,
      })
    }
  }

  return (
    <section className="config-section" style={{ marginTop: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
        <div>
          <h3 className="config-section-title" style={{ margin: 0 }}>Metas & Caixinhas de Reserva</h3>
        </div>
        {!openNew && (
          <button
            type="button"
            className="btn-action-sm"
            onClick={() => { resetForm(); setOpenNew(true) }}
          >
            + Nova Meta
          </button>
        )}
      </div>

      {openNew && (
        <form className="config-pwd-form" onSubmit={handleSubmit} style={{ marginTop: '1rem', marginBottom: '1rem' }}>
          <h4>{editingId ? 'Editar Meta' : 'Cadastrar Nova Meta / Caixinha'}</h4>
          {error && <div className="config-form-error">{error}</div>}

          <div className="goal-form-grid-2">
            <label className="budget-field">
              <span className="budget-field-label">Nome da Meta</span>
              <input
                className="config-inline-input"
                placeholder="Ex: Reserva de Emergência, Viagem, Investimento"
                value={name}
                onChange={e => setName(e.target.value)}
                required
                autoFocus
              />
            </label>

            <label className="budget-field">
              <span className="budget-field-label">Valor Alvo (R$)</span>
              <input
                className="config-inline-input"
                type="number"
                step="0.01"
                placeholder="5000.00"
                value={targetAmount}
                onChange={e => setTargetAmount(e.target.value)}
                required
              />
            </label>
          </div>

          <div className="goal-form-grid-3">
            <label className="budget-field">
              <span className="budget-field-label">Descrição (opcional)</span>
              <input
                className="config-inline-input"
                placeholder="Ex: Para emergências ou aportes futuros"
                value={description}
                onChange={e => setDescription(e.target.value)}
              />
            </label>

            <label className="budget-field">
              <span className="budget-field-label">Data Alvo</span>
              <input
                className="config-inline-input"
                type="date"
                value={targetDate}
                onChange={e => setTargetDate(e.target.value)}
              />
            </label>

            <label className="budget-field">
              <span className="budget-field-label">Cor</span>
              <input
                className="config-inline-input"
                type="color"
                style={{ height: '36px', padding: '2px' }}
                value={color}
                onChange={e => setColor(e.target.value)}
              />
            </label>
          </div>

          <div className="config-form-actions">
            <button type="button" className="btn-action-sm btn-action-ghost" onClick={resetForm}>
              Cancelar
            </button>
            <button type="submit" className="btn-action-sm" disabled={createMutation.isPending || updateMutation.isPending}>
              {editingId ? 'Salvar Alterações' : 'Criar Meta'}
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <p className="proj-empty">Carregando metas...</p>
      ) : goals.length === 0 ? (
        <p className="proj-empty">Nenhuma meta cadastrada no momento.</p>
      ) : (
        <div className="budget-minimal-list">
          {goals.map(g => {
            const isCompleted = g.progress >= 100 || g.isAchieved
            const percentFormatted = Math.min(999, Math.round(g.progress))

            return (
              <div key={g.id} className="budget-row-minimal">
                <div className="budget-row-minimal-main">
                  <div className="budget-row-minimal-title">
                    <span className="day-tx-kind saving" aria-hidden="true">M</span>
                    <strong className="budget-row-minimal-name">{g.name}</strong>
                    {isCompleted && <span className="day-tx-tag">Conquistada</span>}
                    {g.description && <span className="budget-row-minimal-notes">{g.description}</span>}
                  </div>

                  <div className="budget-minimal-bar-track">
                    <div
                      className={`budget-minimal-bar-fill${isCompleted ? ' is-completed' : ''}`}
                      style={{
                        width: `${Math.min(100, g.progress)}%`,
                        background: isCompleted ? '#15803d' : g.color || '#15803d',
                      }}
                    />
                  </div>
                </div>

                <div className="budget-row-minimal-values">
                  <div className="budget-row-minimal-amt">
                    <span className="acc-num">{formatMoney(g.savedAmount)}</span>
                    <span className="budget-row-minimal-limit">de {formatMoney(g.targetAmount)}</span>
                  </div>
                  <div className="budget-row-minimal-sub">
                    <span className="budget-row-minimal-status">
                      {isCompleted
                        ? '100% atingido'
                        : g.targetDate
                        ? `Até ${g.targetDate}`
                        : `Falta ${formatMoney(Math.max(0, g.remaining))}`}
                    </span>
                    <span className="budget-row-minimal-pct">({percentFormatted}%)</span>
                  </div>
                </div>

                <div className="budget-row-minimal-actions">
                  <button
                    type="button"
                    className="day-tx-del"
                    title="Editar meta"
                    onClick={() => handleStartEdit(g)}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className="day-tx-del"
                    title="Excluir meta"
                    onClick={() => {
                      if (confirm(`Remover meta "${g.name}"?`)) removeMutation.mutate(g.id)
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
  )
}
