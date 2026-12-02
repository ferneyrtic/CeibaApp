import React, { useState } from 'react';
import { Edit2, X, AlertCircle } from 'lucide-react';
import Modal from './Modal';
import { formatCOP } from '../utils/helpers';
import { actualizarCuotaManual } from '../lib/api/cuotas';
import { registrarAccion } from '../lib/api/auditApi';

const ESTADOS_VALIDOS = ['AL DÍA', 'POR VENCER', 'VENCIDA', 'PAGA', 'ABONO AL DÍA', 'ABONO EN MORA'];
const MEDIOS_PAGO = ['TRANSFERENCIA', 'EFECTIVO', 'CONSIGNACIÓN', 'CHEQUE', 'DATÁFONO', 'OTRO'];
const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

export default function ModalEditarCuota({ cuota, onClose, onSuccess }) {
  const isMultipleActual = cuota?.observacion?.toUpperCase().includes('PAGO MÚLTIPLE') || false;
  let mesDetectado = MESES[0];
  if (isMultipleActual) {
    for (const m of MESES) {
      if (cuota?.observacion?.toUpperCase().includes(m)) {
        mesDetectado = m;
        break;
      }
    }
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const obsInitUpper = String(cuota?.observacion || '').toUpperCase();
  const isVencidaInit = cuota?.fecha_vencimiento && String(cuota.fecha_vencimiento).slice(0, 10) < todayStr;
  const isAbonoInicial = (cuota?.estado_cuota !== 'PAGA' && (Number(cuota?.valor_pagado) || 0) > 0) ||
    obsInitUpper.includes('ABONO EN MORA') || obsInitUpper.includes('ABONO AL DÍA');
  const estadoInicial = obsInitUpper.includes('ABONO EN MORA')
    ? 'ABONO EN MORA'
    : obsInitUpper.includes('ABONO AL DÍA')
    ? 'ABONO AL DÍA'
    : isAbonoInicial
    ? (isVencidaInit || cuota?.estado_cuota === 'VENCIDA' ? 'ABONO EN MORA' : 'ABONO AL DÍA')
    : (cuota?.estado_cuota || 'AL DÍA');

  const [numeroCuota, setNumeroCuota] = useState(cuota?.numero_cuota || 1);
  const [fechaVencimiento, setFechaVencimiento] = useState(cuota?.fecha_vencimiento || '');
  const [valorCuota, setValorCuota] = useState(cuota?.valor_cuota || '');
  const [estadoCuota, setEstadoCuota] = useState(estadoInicial);
  const [fechaPago, setFechaPago] = useState(cuota?.fecha_pago || '');
  const [valorPagado, setValorPagado] = useState(cuota?.valor_pagado || '');
  const [medioPago, setMedioPago] = useState(cuota?.medio_pago || 'TRANSFERENCIA');
  const [esPagoMultiple, setEsPagoMultiple] = useState(isMultipleActual);
  const [mesMultiple, setMesMultiple] = useState(mesDetectado);
  const [observacion, setObservacion] = useState(cuota?.observacion || '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      let fechaFinal = esPagoMultiple ? null : (fechaPago || null);
      let obsFinal = observacion ? observacion.trim() : '';

      if (esPagoMultiple) {
        const tag = `PAGO MÚLTIPLE - ${mesMultiple}`;
        if (!obsFinal.includes(tag)) {
          obsFinal = obsFinal ? `${tag} | ${obsFinal}` : tag;
        }
      }

      let estadoDb = estadoCuota;
      // Limpiar etiquetas previas de abono antes de aplicar la nueva
      obsFinal = obsFinal
        .replace(/\[ABONO EN MORA\]\s*/gi, '')
        .replace(/\[ABONO AL DÍA\]\s*/gi, '')
        .trim();

      if (estadoCuota === 'ABONO AL DÍA' || estadoCuota === 'ABONO') {
        const tStr = new Date().toISOString().slice(0, 10);
        estadoDb = (fechaVencimiento && fechaVencimiento < tStr) ? 'VENCIDA' : 'AL DÍA';
        obsFinal = obsFinal ? `[ABONO AL DÍA] ${obsFinal}` : '[ABONO AL DÍA]';
      } else if (estadoCuota === 'ABONO EN MORA') {
        estadoDb = 'VENCIDA';
        obsFinal = obsFinal ? `[ABONO EN MORA] ${obsFinal}` : '[ABONO EN MORA]';
      }

      await actualizarCuotaManual(cuota.id, {
        numero_cuota: Number(numeroCuota),
        fecha_vencimiento: fechaVencimiento || null,
        valor_cuota: Number(valorCuota) || 0,
        estado_cuota: estadoDb,
        fecha_pago: fechaFinal,
        valor_pagado: Number(valorPagado) || 0,
        medio_pago: medioPago || null,
        observacion: obsFinal || null
      });

      // Registrar en el Log de Auditoría
      try {
        await registrarAccion({
          modulo: 'CUOTAS',
          accion: 'CUOTA_EDITADA_MANUALMENTE',
          lote_id_str: cuota?.id_lote || cuota?.lote_id_str || `Venta #${cuota.venta_id}`,
          descripcion: `Edición de cuota #${numeroCuota}: Estado a "${estadoCuota}", pagado: $${Number(valorPagado || 0).toLocaleString('es-CO')}, fecha: ${fechaFinal || 'Sin fecha'}`
        });
      } catch (logErr) {
        console.warn('Aviso guardando log de cuota:', logErr);
      }

      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      console.error(err);
      setError(err.message || 'Error actualizando la cuota');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal onClose={onClose} maxWidth={540}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Edit2 size={16} color="var(--accent)" />
          Ajuste Manual — Cuota #{cuota?.numero_cuota}
        </div>
        <button className="btn btn-ghost" onClick={onClose} style={{ padding: 4 }}>
          <X size={16} />
        </button>
      </div>

      {error && (
        <div className="alert-banner red" style={{ marginBottom: 12 }}>
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 600, display: 'block', marginBottom: 3 }}># Cuota:</label>
            <input
              type="number"
              className="search-input"
              value={numeroCuota}
              onChange={e => setNumeroCuota(e.target.value)}
              required
              min="1"
            />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 600, display: 'block', marginBottom: 3 }}>Fecha Vencimiento:</label>
            <input
              type="date"
              className="search-input"
              value={fechaVencimiento}
              onChange={e => setFechaVencimiento(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 600, display: 'block', marginBottom: 3 }}>Valor Cuota ($ COP):</label>
            <input
              type="number"
              className="search-input"
              value={valorCuota}
              onChange={e => setValorCuota(e.target.value)}
              required
            />
            {valorCuota > 0 && (
              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{formatCOP(valorCuota)}</span>
            )}
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, display: 'block', marginBottom: 5 }}>Estado de la Cuota:</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {[
                { key: 'PAGA', label: '✓ PAGA', color: '#15803d', bg: '#dcfce7', border: '#22c55e' },
                { key: 'AL DÍA', label: '🔵 AL DÍA', color: '#1d4ed8', bg: '#dbeafe', border: '#3b82f6' },
                { key: 'POR VENCER', label: '🟠 POR VENCER', color: '#c2410c', bg: '#ffedd5', border: '#f97316' },
                { key: 'ABONO AL DÍA', label: '🟡 ABONO AL DÍA', color: '#b45309', bg: '#fef3c7', border: '#f59e0b' },
                { key: 'ABONO EN MORA', label: '🟣 ABONO EN MORA', color: '#7e22ce', bg: '#f3e8ff', border: '#9333ea' },
                { key: 'VENCIDA', label: '🔴 VENCIDA', color: '#991b1b', bg: '#fecaca', border: '#dc2626' },
              ].map(st => {
                const active = estadoCuota === st.key;
                return (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => setEstadoCuota(st.key)}
                    style={{
                      padding: '6px 4px',
                      fontSize: 10.5,
                      fontWeight: 800,
                      borderRadius: 6,
                      cursor: 'pointer',
                      border: active ? `2px solid ${st.border}` : '1px solid var(--border)',
                      background: active ? st.bg : 'var(--bg-card)',
                      color: active ? st.color : 'var(--text-muted)',
                      boxShadow: active ? `0 0 0 2px ${st.bg}` : 'none',
                      transition: 'all 0.12s ease',
                    }}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Banner explicativo distintivo para Abono Al Día vs Abono en Mora */}
        {(estadoCuota === 'ABONO AL DÍA' || estadoCuota === 'ABONO EN MORA') && (
          <div style={{
            padding: '9px 12px',
            borderRadius: 8,
            fontSize: 11.5,
            lineHeight: 1.4,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            background: estadoCuota === 'ABONO EN MORA' ? '#faf5ff' : '#fffbeb',
            border: estadoCuota === 'ABONO EN MORA' ? '1.5px solid #c084fc' : '1.5px solid #fcd34d',
            color: estadoCuota === 'ABONO EN MORA' ? '#6b21a8' : '#92400e',
          }}>
            <div>
              {estadoCuota === 'ABONO EN MORA' ? (
                <>
                  <strong>🟣 ABONO EN MORA (Cuota vencida con pago parcial):</strong> El cliente abonó una parte, pero la fecha de vencimiento ya pasó y el saldo faltante sigue contando como <strong>mora</strong>.
                </>
              ) : (
                <>
                  <strong>🟡 ABONO AL DÍA (Cuota vigente con pago parcial):</strong> El cliente adelantó una parte antes de su vencimiento; la cuota <strong>NO cuenta en mora</strong> hasta su fecha límite.
                </>
              )}
            </div>
            {Number(valorCuota) > 0 && (
              <div style={{
                flexShrink: 0, textAlign: 'right', padding: '4px 8px', borderRadius: 6,
                background: '#ffffff', border: '1px solid rgba(0,0,0,0.08)', fontWeight: 700
              }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Faltante</div>
                <div style={{ color: estadoCuota === 'ABONO EN MORA' ? '#9333ea' : '#d97706' }}>
                  {formatCOP(Math.max(0, (Number(valorCuota) || 0) - (Number(valorPagado) || 0)))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Datos del pago */}
        <div style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: 8, padding: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: 'var(--text-primary)' }}>
            💳 Información del Pago
          </div>

          <div style={{ marginBottom: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={esPagoMultiple}
                onChange={e => setEsPagoMultiple(e.target.checked)}
              />
              <span>Es Pago Múltiple (Registrado solo por mes)</span>
            </label>
          </div>

          {esPagoMultiple ? (
            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>Mes de Pago:</label>
              <select
                className="search-input"
                value={mesMultiple}
                onChange={e => setMesMultiple(e.target.value)}
                style={{ width: '100%' }}
              >
                {MESES.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
          ) : (
            <div style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                <label style={{ fontSize: 11, color: 'var(--text-muted)' }}>Fecha de Pago:</label>
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date();
                    const y = d.getFullYear();
                    const m = String(d.getMonth() + 1).padStart(2, '0');
                    const day = String(d.getDate()).padStart(2, '0');
                    setFechaPago(`${y}-${m}-${day}`);
                  }}
                  style={{
                    background: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    color: '#1d4ed8',
                    fontSize: 10,
                    fontWeight: 700,
                    borderRadius: 4,
                    padding: '1px 6px',
                    cursor: 'pointer'
                  }}
                >
                  Hoy
                </button>
              </div>
              <input
                type="date"
                className="search-input"
                value={fechaPago}
                onChange={e => setFechaPago(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>Valor Pagado ($):</label>
              <input
                type="number"
                className="search-input"
                value={valorPagado}
                onChange={e => setValorPagado(e.target.value)}
                style={{ width: '100%' }}
              />
              {valorPagado > 0 && (
                <span style={{ fontSize: 10, color: '#16a34a' }}>{formatCOP(valorPagado)}</span>
              )}
            </div>
            <div>
              <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>Medio de Pago:</label>
              <select
                className="search-input"
                value={medioPago}
                onChange={e => setMedioPago(e.target.value)}
                style={{ width: '100%' }}
              >
                {MEDIOS_PAGO.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
          </div>
        </div>

        <div>
          <label style={{ fontSize: 11, fontWeight: 600, display: 'block', marginBottom: 3 }}>Observación / Ajuste:</label>
          <input
            type="text"
            className="search-input"
            value={observacion}
            onChange={e => setObservacion(e.target.value)}
            style={{ width: '100%' }}
            placeholder="Ej: Descuento asesor, permuta, corrección..."
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Guardando...' : 'Guardar Ajuste'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
