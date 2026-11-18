import React, { useId, useState } from "react";

export function Notice({ error, success, loading }) {
  return (
    <>
      {loading && <p role="status">Carregando…</p>}
      {error && (
        <p className="v2-error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="v2-success" role="status">
          {success}
        </p>
      )}
    </>
  );
}
export function Field({ label, children, ...props }) {
  const id = useId();
  function connect(nodes) {
    return React.Children.map(nodes, (child) => {
      if (!React.isValidElement(child)) return child;
      if (child.type === React.Fragment)
        return React.cloneElement(child, {}, connect(child.props.children));
      return ["input", "select", "textarea"].includes(child.type)
        ? React.cloneElement(child, { id, "aria-labelledby": id + "-label" })
        : child;
    });
  }
  return (
    <label className="v2-field" htmlFor={id}>
      <span id={id + "-label"}>{label}</span>
      {children ? (
        connect(children)
      ) : (
        <input {...props} id={id} aria-labelledby={id + "-label"} />
      )}
    </label>
  );
}
export function Empty({ children = "Nenhum registro disponível." }) {
  return <p className="v2-empty">{children}</p>;
}
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function run(fn, message = "Alteração salva.") {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const result = await fn();
      setSuccess(message);
      return result;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, success, run };
}
