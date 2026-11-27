'use client';

import { useState, useRef, useEffect } from 'react';

interface Message {
  id: string;
  role: 'user' | 'agent';
  content: string;
}

const CLIENTS = [
  { nom: 'Sophie Martin', email: 'sophie.martin@exemple.fr' },
  { nom: 'Lucas Bernard', email: 'lucas.b@exemple.fr' },
];

const ACTIONS = [
  { icon: '📋', label: 'Lister mes commandes', prompt: 'Je veux voir toutes mes commandes.' },
  { icon: '❌', label: 'Annuler une commande', prompt: 'Je veux annuler ma commande.' },
  { icon: '🚚', label: 'Statut de livraison', prompt: 'Quel est le statut de mon colis ?' },
  { icon: '↩️', label: 'Demander un retour', prompt: 'Comment faire un retour de commande ?' },
];

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [currentClient, setCurrentClient] = useState<string>('Sophie Martin');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (text: string, clientOverride?: string) => {
    if (!text.trim() || loading) return;

    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: text.trim() };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    const activeClient = clientOverride ?? currentClient;

    try {
      const res = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: text.trim(),
          client: activeClient,
        }),
      });
      const data = await res.json();

      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: 'agent',
          content: data.error || data.reponse,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: 'agent',
          content: '⚠️ Service temporairement indisponible. Veuillez réessayer.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectClient = (nom: string) => {
    setCurrentClient(nom);
    // Démarre une session propre pour ce client
    setMessages([]);
    sendMessage(`Bonjour, je suis ${nom}.`, nom);
  };

  return (
    <div className="app-shell">
      {/* Header avec la liste des clients à droite */}
      <header className="header">
        <div className="header-brand">
          <div className="header-icon">📦</div>
          <h1>Service Client & Commandes</h1>
        </div>

        {/* Liste des clients à la place de "Agent Intelligent" */}
        <div className="header-clients">
          <label htmlFor="client-select" className="header-clients-label">Client :</label>
          <select
            id="client-select"
            className="client-select"
            value={currentClient || ''}
            onChange={(e) => {
              if (e.target.value) handleSelectClient(e.target.value);
            }}
          >
            <option value="" disabled>-- Choisir un client --</option>
            {CLIENTS.map((c) => (
              <option key={c.email} value={c.nom}>
                {c.nom} ({c.email})
              </option>
            ))}
          </select>
        </div>
      </header>

      {/* Sidebar avec actions rapides */}
      <aside className="sidebar">
        <div>
          <div className="sidebar-title">Actions rapides</div>
          {ACTIONS.map((a) => (
            <button
              key={a.label}
              className="quick-btn"
              onClick={() => sendMessage(a.prompt)}
            >
              <span>{a.icon}</span>
              <span>{a.label}</span>
            </button>
          ))}
        </div>
      </aside>

      {/* Zone de discussion */}
      <main className="chat-area">
        {messages.length === 0 && !loading ? (
          <div className="empty-state">
            <div className="empty-icon">💬</div>
            <h2>Bienvenue sur votre espace client</h2>
            <p>Sélectionnez un client en haut ou posez directement votre question ci-dessous.</p>
          </div>
        ) : (
          <div className="messages-container">
            {messages.map((msg) => (
              <div key={msg.id} className={`message ${msg.role}`}>
                <div className={`avatar ${msg.role === 'agent' ? 'agent-av' : 'user-av'}`}>
                  {msg.role === 'agent' ? '🤖' : '👤'}
                </div>
                <div className="bubble">{msg.content}</div>
              </div>
            ))}

            {loading && (
              <div className="message agent">
                <div className="avatar agent-av">🤖</div>
                <div className="bubble">
                  <div className="loading-dots">
                    <div className="dot" />
                    <div className="dot" />
                    <div className="dot" />
                  </div>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}

        {/* Barre de saisie */}
        <div className="input-container">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            placeholder="Posez votre question... (Entrée pour envoyer)"
            disabled={loading}
            rows={1}
          />
          <button
            className="send-button"
            onClick={() => sendMessage(input)}
            disabled={loading || !input.trim()}
          >
            ➤
          </button>
        </div>
      </main>
    </div>
  );
}
