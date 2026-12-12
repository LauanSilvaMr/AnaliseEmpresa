/** Ícones de traço (24×24) dos painéis do Superadmin; herdam a cor do texto. */
const P: Record<string, string> = {
  contas: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3 19.5c.6-3.2 3-5 6-5s5.4 1.8 6 5M16.5 4.8a3.4 3.4 0 0 1 0 6.4M18.5 14.6c1.4.8 2.3 2.4 2.5 4.9',
  ativa: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8 12.5l2.7 2.7L16.5 9.5',
  escudo: 'M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6l-7-3ZM9 12l2 2 4-4',
  analista: 'M4 5h16v11H4zM8 20h8M12 16v4M8 9.5h5M8 12.5h8',
  email: 'M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11ZM3.8 7l8.2 6 8.2-6',
  enviar: 'M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z',
  fila: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
  alcance: 'M3 12h4l3-8 4 16 3-8h4',
  todos: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3.5 9h17M3.5 15h17M12 3c2.4 2.6 3.6 5.6 3.6 9s-1.2 6.4-3.6 9c-2.4-2.6-3.6-5.6-3.6-9S9.6 5.6 12 3Z',
  interna: 'M4 20V8l8-4 8 4v12M9 20v-6h6v6M4 20h16',
  empresa: 'M3.5 20.5h17M5.5 20.5v-14A1.5 1.5 0 0 1 7 5h6a1.5 1.5 0 0 1 1.5 1.5v14M14.5 10.5h3a1.5 1.5 0 0 1 1.5 1.5v8.5M8.5 9h2M8.5 12.5h2M8.5 16h2',
  painel: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  chave: 'M15 9a4 4 0 1 1-3.5 6L4 21v-3h2v-2h2l2.5-2.5A4 4 0 0 1 15 9Zm1.5-1.5h.01',
  relogio: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  busca: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
  pausa: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM10 9v6M14 9v6',
  bloqueio: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM5.6 5.6l12.8 12.8',
  seta: 'M9 6l6 6-6 6',
};
export function Icone({ nome, tamanho = 18 }: { nome: keyof typeof P | string; tamanho?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={P[nome] || P.painel} />
    </svg>
  );
}
