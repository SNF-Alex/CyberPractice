import { useState } from 'react'
import './App.css'

function App() {
  const [form, setForm] = useState({ name: '', email: '', message: '' })
  const [status, setStatus] = useState({ loading: false, ok: null, msg: '' })

  const onChange = (e) => {
    const { name, value } = e.target
    setForm((f) => ({ ...f, [name]: value }))
  }

  const onSubmit = async (e) => {
    e.preventDefault()
    if (!form.name || !form.email || !form.message) {
      setStatus({ loading: false, ok: false, msg: 'Please fill out all fields.' })
      return
    }

    setStatus({ loading: true, ok: null, msg: '' })

    try {
      const resp = await fetch('http://localhost:3000/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.name, email: form.email, message: form.message }),
      })

      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}))
        throw new Error(data.error || 'Failed to send')
      }

      const data = await resp.json()
      // Debug: show partial key info for verification without exposing full key
      console.log('EmailJS public key last4:', data.debug_key_last4)

      setStatus({ loading: false, ok: true, msg: 'Message sent successfully!' })
      setForm({ name: '', email: '', message: '' })
    } catch (err) {
      console.error(err)
      setStatus({ loading: false, ok: false, msg: 'Failed to send. Please try again later.' })
    }
  }

  return (
    <div className="container">
      <h1>Contact Us</h1>
      <form className="form" onSubmit={onSubmit}>
        <label>
          Name
          <input
            type="text"
            name="name"
            value={form.name}
            onChange={onChange}
            placeholder="Your name"
            required
          />
        </label>

        <label>
          Email
          <input
            type="email"
            name="email"
            value={form.email}
            onChange={onChange}
            placeholder="you@example.com"
            required
          />
        </label>

        <label>
          Message
          <textarea
            name="message"
            rows={5}
            value={form.message}
            onChange={onChange}
            placeholder="How can we help?"
            required
          />
        </label>

        <button type="submit" disabled={status.loading}>
          {status.loading ? 'Sending…' : 'Send'}
        </button>
      </form>

      {status.msg && (
        <p className={`status ${status.ok ? 'ok' : 'err'}`}>{status.msg}</p>
      )}
    </div>
  )
}

export default App
