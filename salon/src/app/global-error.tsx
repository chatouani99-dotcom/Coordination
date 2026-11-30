"use client";

export default function GlobalError() {
  return (
    <html lang="fr">
      <body style={{ fontFamily: "system-ui, sans-serif", textAlign: "center", padding: "15vh 16px", background: "#f8f3f4", color: "#2b1a21" }}>
        <h1 style={{ fontSize: 22 }}>Un problème est survenu.</h1>
        <p>Rien n&apos;est perdu. Rechargez la page et réessayez.</p>
        <button onClick={() => window.location.reload()} style={{ marginTop: 16, padding: "12px 20px", borderRadius: 8, border: 0, background: "#8e2c50", color: "#fff", fontSize: 16, fontWeight: 600 }}>Recharger</button>
      </body>
    </html>
  );
}
