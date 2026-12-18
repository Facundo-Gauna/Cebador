"use client";
/* eslint-disable jsx-a11y/alt-text -- react-pdf images have no alt attribute */

import { Document, Image, Page, pdf, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatAnswer } from "@/lib/answer-format";
import { describeDevice } from "@/lib/device";
import { fmtDate, fmtDateTime, fmtDuration } from "@/lib/format";
import { isFileType, visibleQuestionIds } from "@/lib/questions";
import { STATUS_LABELS } from "@/lib/status";
import type { Detail } from "./assignment-detail";

const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10.5, fontFamily: "Helvetica", color: "#1f2937", lineHeight: 1.4 },
  header: { flexDirection: "row", alignItems: "center", marginBottom: 16 },
  logo: { width: 32, height: 32, marginRight: 10 },
  brand: { fontSize: 9, color: "#3f6b3a" },
  title: { fontSize: 18, fontFamily: "Helvetica-Bold", color: "#2c4b29" },
  meta: { marginBottom: 14, padding: 10, backgroundColor: "#f4f1ea", borderRadius: 4 },
  metaRow: { flexDirection: "row", marginBottom: 2 },
  metaKey: { width: 90, color: "#6b7280" },
  section: { fontSize: 13, fontFamily: "Helvetica-Bold", marginTop: 14, marginBottom: 6, color: "#2c4b29" },
  q: { marginBottom: 8, paddingBottom: 6, borderBottomWidth: 0.5, borderBottomColor: "#e5dccb" },
  prompt: { fontFamily: "Helvetica-Bold", color: "#4b5563", marginBottom: 2 },
  muted: { color: "#9ca3af", fontFamily: "Helvetica-Oblique" },
  photos: { flexDirection: "row", flexWrap: "wrap", marginTop: 4 },
  photo: { width: 160, height: 160, objectFit: "cover", marginRight: 6, marginBottom: 6 },
  footer: { position: "absolute", bottom: 20, left: 40, right: 40, fontSize: 8, color: "#9ca3af", flexDirection: "row", justifyContent: "space-between" },
});

/** Fetches a picture and turns it into a JPEG, because the PDF library can't read WebP. */
async function toJpeg(url: string, maxSide = 1000): Promise<string | null> {
  try {
    const res = await fetch(url, { credentials: "same-origin" });
    if (!res.ok) return null;
    const bmp = await createImageBitmap(await res.blob());
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return c.toDataURL("image/jpeg", 0.8);
  } catch {
    return null;
  }
}

function slug(x: string) {
  return x
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

export async function downloadPdf(d: Detail) {
  const a = d.assignment;
  const t = a.snapshot;
  const visible = visibleQuestionIds(t, d.answers);
  const ready = d.files.filter((f) => f.status === "ready");
  const photos = new Map<string, string>();
  for (const f of ready.filter((f) => f.kind === "photo" && visible.has(f.questionId))) {
    const jpg = await toJpeg(`/api/admin/files/${f.id}`);
    if (jpg) photos.set(f.id, jpg);
  }
  const logo = await toJpeg("/icons/logo-256.png", 128);
  const consent = d.consents[0];

  const doc = (
    <Document title={`${t.title} - ${d.client.name}`} author="Cebador" creator="Cebador">
      <Page size="A4" style={s.page} wrap>
        <View style={s.header}>
          {logo && <Image src={logo} style={s.logo} />}
          <View>
            <Text style={s.brand}>Cebador</Text>
            <Text style={s.title}>{t.title}</Text>
          </View>
        </View>
        <View style={s.meta}>
          {(
            [
              ["Cliente", `${d.client.name}${d.client.company ? ` · ${d.client.company}` : ""}`],
              ["Estado", STATUS_LABELS[a.status]],
              ["Enviado", a.submittedAt ? `${fmtDateTime(a.submittedAt)}${a.submission?.device ? ` desde ${describeDevice(a.submission.device)}` : ""}` : "Todavía no"],
              ["Aviso aceptado", consent ? `${fmtDateTime(consent.acceptedAt)} desde ${describeDevice(consent.device)}` : "No"],
              ["Versión", String(a.templateVersion)],
            ] as const
          ).map(([k, v]) => (
            <View key={k} style={s.metaRow}>
              <Text style={s.metaKey}>{k}</Text>
              <Text>{v}</Text>
            </View>
          ))}
        </View>
        {t.sections.map((sec) => (
          <View key={sec.id}>
            <Text style={s.section}>{sec.title || "Sin título"}</Text>
            {sec.questions
              .filter((q) => q.type !== "info")
              .map((q) => {
                const shown = visible.has(q.id);
                const files = ready.filter((f) => f.questionId === q.id);
                const text = formatAnswer(q, d.answers[q.id]);
                return (
                  <View key={q.id} style={s.q} wrap={false}>
                    <Text style={s.prompt}>{q.prompt}</Text>
                    {!shown ? (
                      <Text style={s.muted}>No aplicaba</Text>
                    ) : isFileType(q.type) ? (
                      files.length === 0 ? (
                        <Text style={s.muted}>Sin archivos</Text>
                      ) : q.type === "photo" ? (
                        <View style={s.photos}>
                          {files.map((f) =>
                            photos.has(f.id) ? (
                              <Image key={f.id} src={photos.get(f.id)!} style={s.photo} />
                            ) : (
                              <Text key={f.id} style={s.muted}>
                                (foto no disponible)
                              </Text>
                            ),
                          )}
                        </View>
                      ) : (
                        files.map((f) => (
                          <Text key={f.id}>
                            {q.type === "audio" ? "Audio" : "Video"} de {fmtDuration(f.durationMs)} (se escucha o se ve en el
                            panel)
                          </Text>
                        ))
                      )
                    ) : text ? (
                      <Text>{text}</Text>
                    ) : (
                      <Text style={s.muted}>Sin respuesta</Text>
                    )}
                  </View>
                );
              })}
          </View>
        ))}
        <View style={s.footer} fixed>
          <Text>
            {d.client.name} · {t.title}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages} · ${fmtDate(new Date())}`} />
        </View>
      </Page>
    </Document>
  );

  const blob = await pdf(doc).toBlob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slug(d.client.name)}-${slug(t.title)}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
