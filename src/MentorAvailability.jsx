import React, { useState } from "react";
import { api } from "./api.js";
export default function MentorAvailability({ mentor, onChange }) {
  const [day, setDay] = useState(1),
    [start, setStart] = useState("09:00"),
    [end, setEnd] = useState("17:00"),
    [timezone, setTimezone] = useState(mentor.timezone),
    [slots, setSlots] = useState(mentor.slots || []),
    [error, setError] = useState("");
  const days = [
    "Segunda",
    "Terça",
    "Quarta",
    "Quinta",
    "Sexta",
    "Sábado",
    "Domingo",
  ];
  return (
    <details>
      <summary>Disponibilidade semanal de {mentor.name}</summary>
      <p>{mentor.availability}</p>
      {error && <p role="alert">{error}</p>}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api("/development/mentors/" + mentor.id + "/availability", {
              method: "POST",
              body: { timezone, slots, revision: mentor.revision },
            });
            await onChange();
          } catch (e) {
            setError(e.message);
          }
        }}
      >
        <label>
          Fuso horário
          <input
            required
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
          />
        </label>
        <label>
          Dia
          <select value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {days.map((d, i) => (
              <option key={d} value={i + 1}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label>
          Início
          <input
            type="time"
            required
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          Fim
          <input
            type="time"
            required
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="button secondary"
          onClick={() => setSlots([...slots, { weekday: day, start, end }])}
        >
          Adicionar janela
        </button>
        {slots.map((s, i) => (
          <p key={i}>
            {days[s.weekday - 1]} · {s.start}–{s.end}{" "}
            <button
              type="button"
              className="button secondary"
              onClick={() => setSlots(slots.filter((_, j) => j !== i))}
            >
              Remover janela
            </button>
          </p>
        ))}
        {!slots.length && (
          <p>
            Sem janela semanal: agendamento por acordo, conforme disponibilidade
            descrita.
          </p>
        )}
        <button className="button primary">Salvar disponibilidade</button>
      </form>
    </details>
  );
}
