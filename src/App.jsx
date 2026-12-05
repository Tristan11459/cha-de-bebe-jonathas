import React, { useState } from 'react'
import { supabase } from './lib/supabase'
import {
  Heart, Baby, Gift, ShieldCheck, ArrowLeft,
  LoaderCircle, CheckCircle, Lock
} from 'lucide-react'

const GIFT_KEYS = ['gifts', 'items', 'products', 'presents', 'presentes']

// O app não pode presumir um único formato de resposta do banco: aceita categorias
// com a lista em `gifts` (ou `items`, `products`...), lista plana de presentes e objeto por categoria.
function normalizeCatalog(raw) {
  if (!raw) return []
  const list = Array.isArray(raw)
    ? raw
    : Object.entries(raw).map(([name, value]) =>
        Array.isArray(value) ? { name, gifts: value } : { name, ...value })

  const categories = []
  const flat = new Map()

  list.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return
    const key = GIFT_KEYS.find(k => Array.isArray(entry[k]))
    if (key) {
      categories.push({
        id: entry.id ?? entry.name ?? index,
        name: entry.name ?? entry.category_name ?? entry.title ?? 'Presentes',
        gifts: entry[key].map(normalizeGift)
      })
    } else {
      const name = entry.category_name ?? entry.category ?? entry.categoria ?? 'Presentes'
      if (!flat.has(name)) flat.set(name, { id: name, name, gifts: [] })
      flat.get(name).gifts.push(normalizeGift(entry))
    }
  })

  return [...categories, ...flat.values()]
}

function normalizeGift(gift) {
  const left = [gift.remaining, gift.slots_left, gift.spots_left, gift.available_slots]
    .find(v => typeof v === 'number')
  let available = true
  if (typeof gift.available === 'boolean') available = gift.available
  else if (typeof gift.is_available === 'boolean') available = gift.is_available
  else if (left !== undefined) available = left > 0
  return { ...gift, id: gift.id ?? gift.gift_id, available }
}

function normalizeSelected(list) {
  return (list || []).map(x => (x && typeof x === 'object' ? (x.gift_id ?? x.id) : x))
}

function GiftOption({ gift, checked, onToggle }) {
  // Indisponível só bloqueia quem ainda não reservou; quem já reservou pode desmarcar e liberar a vaga.
  const blocked = gift.available === false && !checked
  const status = blocked
    ? 'ITEM NÃO MAIS DISPONÍVEL PARA SELEÇÃO.'
    : checked ? 'Selecionado' : 'Disponível'

  return (
    <label className={`gift-option${checked ? ' is-selected' : ''}${blocked ? ' is-disabled' : ''}`}>
      <input
        type="checkbox"
        className="gift-input"
        checked={checked}
        disabled={blocked}
        onChange={() => onToggle(gift.id)}
      />
      <span className="custom-checkbox" aria-hidden="true">{checked ? '✓' : ''}</span>
      <span className="gift-text">
        <strong>{gift.name}</strong>
        <small>{[gift.brand, gift.model].filter(Boolean).join(' ')}</small>
      </span>
      <small className="gift-status">{status}</small>
    </label>
  )
}

export default function App() {
  const [screen, setScreen] = useState('home')
  const [name, setName] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [token, setToken] = useState(
    localStorage.getItem('jonathas_guest_token') || ''
  )
  const [guestData, setGuestData] = useState(null)
  const [selected, setSelected] = useState([])
  const [adminData, setAdminData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')

  async function registerGuest(e) {
    e.preventDefault()
    setLoading(true)
    setMessage('')

    try {
      const { data, error } = await supabase.rpc('register_guest', {
        p_full_name: name,
        p_whatsapp: whatsapp
      })

      if (error) throw error
      if (!data?.access_token) throw new Error('Não foi possível criar seu cadastro.')

      localStorage.setItem('jonathas_guest_token', data.access_token)
      setToken(data.access_token)
      await loadGuest(data.access_token)
    } catch (error) {
      setMessage(error.message)
    } finally {
      setLoading(false)
    }
  }

  async function loadGuest(accessToken = token, keepMessage = false) {
    setLoading(true)
    if (!keepMessage) setMessage('')

    try {
      const { data, error } = await supabase.rpc('get_guest_data', {
        p_access_token: accessToken
      })

      if (error) throw error
      if (!data?.guest) throw new Error('Cadastro não encontrado.')

      setGuestData(data)
      setSelected(normalizeSelected(data.my_gifts))
      setScreen('guest')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setLoading(false)
    }
  }

  async function saveSelection() {
    setLoading(true)
    setMessage('')

    try {
      const { data, error } = await supabase.rpc('save_guest_selection', {
        p_access_token: token,
        p_gift_ids: selected
      })

      if (error) throw error
      if (data?.success === false) throw new Error(data.message || 'Não foi possível salvar.')

      await loadGuest(token, true)
      setMessage('Seus presentes foram atualizados! 💙')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setLoading(false)
    }
  }

  async function adminLogin(e) {
    e.preventDefault()
    setLoading(true)
    setMessage('')

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password
      })

      if (error) throw error

      const { data, error: adminError } = await supabase.rpc('admin_list_guests')
      if (adminError) throw adminError

      const { data: history, error: historyError } =
        await supabase.rpc('admin_list_history')

      if (historyError) throw historyError

      setAdminData({ guests: data, history })
      setScreen('admin')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setLoading(false)
    }
  }

  function toggleGift(id) {
    setSelected(current =>
      current.includes(id)
        ? current.filter(item => item !== id)
        : [...current, id]
    )
  }

  const catalog = normalizeCatalog(guestData?.catalog)
  const totalGifts = catalog.reduce((n, c) => n + c.gifts.length, 0)
  if (guestData && totalGifts === 0) {
    console.warn('[catálogo] nenhum presente reconhecido. Resposta recebida:', guestData.catalog)
  }

  return (
    <main className="app" data-ui="gift-checkbox-v2">
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon">🧸</span>
          <div>
            <strong>Chá de Bebê</strong>
            <small>do Jonathas 💙</small>
          </div>
        </div>
        <button className="admin-link" onClick={() => {
          setMessage('')
          setScreen('login')
        }}>
          <Lock size={15} /> Pais
        </button>
      </header>

      <section className="hero">
        <div className="cloud cloud-one">☁️</div>
        <div className="hero-content">
          <span className="eyebrow">UM NOVO AMOR ESTÁ CHEGANDO</span>
          <div className="crown">👑</div>
          <h1>Chá de Bebê<br /><span>do Jonathas</span></h1>
          <p>Estamos preparando tudo com muito carinho para a chegada do nosso pequeno príncipe!</p>
          <div className="hero-heart"><Heart fill="currentColor" size={18} /></div>
          <div className="hero-buttons">
            <button className="primary-button" onClick={() => setScreen('register')}>
              <Gift size={18} /> Escolher presente
            </button>
            <button className="secondary-button" onClick={() => {
              setMessage('')
              setScreen('access')
            }}>
              Já tenho cadastro
            </button>
          </div>
        </div>
        <div className="cloud cloud-two">☁️</div>
        <div className="stars">✦　⋆　✧　✦</div>
      </section>

      {message && (
        <div className="notice">
          {message}
        </div>
      )}

      {screen === 'register' && (
        <section className="panel">
          <button className="back" onClick={() => setScreen('home')}>
            <ArrowLeft size={17} /> Voltar
          </button>
          <h2>Seja bem-vindo! 💙</h2>
          <p>Informe seus dados para escolher os presentes.</p>
          <form onSubmit={registerGuest}>
            <label>Nome completo</label>
            <input value={name} onChange={e => setName(e.target.value)}
              placeholder="Seu nome completo" required />
            <label>WhatsApp</label>
            <input value={whatsapp} onChange={e => setWhatsapp(e.target.value)}
              placeholder="(00) 00000-0000" required />
            <button className="primary-button full" disabled={loading}>
              {loading ? <LoaderCircle className="spin" /> : 'Continuar'}
            </button>
          </form>
        </section>
      )}

      {screen === 'access' && (
        <section className="panel">
          <button className="back" onClick={() => setScreen('home')}>
            <ArrowLeft size={17} /> Voltar
          </button>
          <h2>Consultar meus presentes</h2>
          <p>Use o acesso salvo neste dispositivo.</p>
          <button className="primary-button full" onClick={() => loadGuest()} disabled={!token || loading}>
            {loading ? 'Carregando...' : 'Acessar minhas escolhas'}
          </button>
          {!token && <p className="hint">Nenhum cadastro salvo neste dispositivo.</p>}
        </section>
      )}

      {screen === 'guest' && guestData && (
        <section className="panel wide">
          <h2>Olá, {guestData.guest.full_name}! 💙</h2>
          <p>Escolha os presentes que deseja levar.</p>
          {totalGifts === 0 && (
            <p className="hint">Não foi possível carregar o catálogo. Vamos conferir a resposta do banco.</p>
          )}
          {catalog.map(category => (
            <div className="category" key={category.id || category.name}>
              <h3>{category.name}</h3>
              {category.gifts.map(gift => (
                <GiftOption
                  key={gift.id}
                  gift={gift}
                  checked={selected.includes(gift.id)}
                  onToggle={toggleGift}
                />
              ))}
            </div>
          ))}
          <button className="primary-button full" onClick={saveSelection} disabled={loading}>
  {loading ? 'Salvando...' : 'Salvar minhas escolhas'}
</button>
</section>
)}

      {screen === 'login' && (
        <section className="panel">
          <button className="back" onClick={() => setScreen('home')}>
            <ArrowLeft size={17} /> Voltar
          </button>
          <h2><ShieldCheck size={22} /> Área dos pais</h2>
          <p>Acesso exclusivo dos responsáveis.</p>
          <form onSubmit={adminLogin}>
            <label>E-mail</label>
            <input type="email" value={email}
              onChange={e => setEmail(e.target.value)} required />
            <label>Senha</label>
            <input type="password" value={password}
              onChange={e => setPassword(e.target.value)} required />
            <button className="primary-button full" disabled={loading}>
              {loading ? 'Entrando...' : 'Entrar no painel'}
            </button>
          </form>
        </section>
      )}

      {screen === 'admin' && adminData && (
        <section className="panel wide">
          <h2>Painel dos pais 💙</h2>
          <div className="stats">
            <div><strong>{adminData.guests?.length || 0}</strong><small>Convidados</small></div>
            <div><strong>{adminData.history?.length || 0}</strong><small>Registros no histórico</small></div>
          </div>
          <h3>Convidados e presentes</h3>
          {(adminData.guests || []).map(guest => (
            <div className="guest-card" key={guest.id}>
              <strong>{guest.full_name}</strong>
              <small>WhatsApp: {guest.whatsapp}</small>
              {(guest.gifts || []).map(gift => (
                <p key={gift.reservation_id}>🎁 {gift.gift_name}</p>
              ))}
            </div>
          ))}
          <h3>Histórico</h3>
          {(adminData.history || []).map(item => (
            <p className="history-item" key={item.id}>
              {item.guest_name || 'Convidado'} — {item.gift_name || 'Presente'} — {item.action}
            </p>
          ))}
          <button className="secondary-button full" onClick={async () => {
            await supabase.auth.signOut()
            setAdminData(null)
            setScreen('home')
          }}>Sair do painel</button>
        </section>
      )}

      {screen === 'home' && (
        <section className="welcome">
          <div className="welcome-icon"><Baby size={28} /></div>
          <h2>Uma lista feita com amor</h2>
          <p>Escolha com carinho um presentinho para o nosso Jonathas.</p>
          <div className="decorative-icons">🧸　☁️　⭐　🍼</div>
        </section>
      )}

      <footer>
        <p><strong>ATENÇÃO, CONVIDADOS! 💙</strong></p>
        <p>Gostaríamos de lembrar que as fraldas deverão ser exclusivamente das marcas Pampers ou Huggies, respeitando os tamanhos e modelos disponíveis na lista.</p>
        <p>Para os produtos de higiene, damos preferência à marca Johnson's.</p>
        <p>Caso algum convidado não tenha condições de adquirir o presente disponível na lista, pedimos gentilmente que entre em contato com a mamãe ou com o papai para conversarmos e encontrarmos uma solução.</p>
        <p>Por gentileza, não substituam as marcas de fraldas especificadas sem autorização dos pais.</p>
        <p><strong>E LEMBRANDO: CONVIDADOS NÃO CONVIDAM!! 😂💙</strong></p>
        <small>Feito com amor para o Jonathas 💙</small>
      </footer>
    </main>
  )
}
