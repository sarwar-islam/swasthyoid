import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import type { DocumentView, ExtractionResponse } from "../../api/types";
import { ErrorNote, Loading, StatusChip } from "../../components/ui";
import { formatDate, useI18n } from "../../i18n/i18n";
import { useLoad, useSession } from "../../session";
import { CheckedText, ReadingCheck, ReadingSteps, Viewer } from "./ReadingCheck";

/** M2/M3: a document's state, and the side-by-side check when it needs review. Raw M6 safety alerts are never shown to the
 * patient (owner decision 2026-11-15). A verifier uses it too, with no timeline link (`toTimeline` null): verifiers never read it. */
export function DocumentPage({ toTimeline = "/patient/timeline" }: { toTimeline?: string | null }) {
  const { id = "" } = useParams();
  const { t, lang } = useI18n();
  const { api } = useSession();
  const doc = useLoad(() => api.request<DocumentView>("GET", `/documents/${id}`), [id]);
  const extraction = useLoad(() => api.request<ExtractionResponse>("GET", `/documents/${id}/extraction`), [id]);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const [focus, setFocus] = useState<Parameters<typeof Viewer>[0]["focus"]>(null);
  const reload = () => { doc.reload(); extraction.reload(); };
  // The worker reads a new document within seconds: check again every 3 s while it waits, for at most 11 minutes: a cloud
  // reading can take some minutes, and the server gives up after 10 (HARD_TIMEOUT in capture/extraction.py)
  // (without a worker, as in the mock, it stays waiting and the manual-entry button is there).
  const waiting = doc.data?.status === "uploaded" || doc.data?.status === "extracting";
  useEffect(() => {
    if (!waiting) return;
    const until = Date.now() + 11 * 60_000;
    const timer = setInterval(() => (Date.now() > until ? clearInterval(timer) : reload()), 3000);
    return () => clearInterval(timer);
  }, [waiting, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (path: string) => {
    setError(null);
    try {
      await api.request("POST", path);
      reload();
    } catch (e) {
      setError(e);
    }
  };

  if (doc.loading && !doc.data) return <Loading />;
  if (!doc.data) return <><h1>{t("tl.docId")}</h1><ErrorNote error={doc.error} onRetry={reload} /></>;
  const d = doc.data;
  const ex = extraction.data;
  const review = d.status === "needs_review" && ex?.text ? ex : null; // null for a moment after the status changes
  const empty = !!review && !review.text!.bn;
  const typed = ex?.extraction?.engine === "manual"; // the patient chose to type it: no reading to report on
  const noMedicine = d.doc_type === "prescription" && !!ex?.reading && !ex.reading.reading.items.some((i) => i.category === "medication");
  const failed = d.status === "extraction_failed" || (empty && !typed);
  const type = <button type="button" onClick={() => act(`/documents/${id}/manual-entry`)}>{t("docpage.manual")}</button>;
  return (
    <>
      <div className="row">
        <h1>{t(`doc.${d.doc_type}`)} · {formatDate(d.created_at, lang)}</h1>
        <StatusChip status={d.status} />
      </div>
      <ErrorNote error={error} />
      {done && d.status === "verified" && (
        <p className="ok-note" role="status">{toTimeline ? <>{t("verify.done")} <Link to={toTimeline}>{t("verify.toTimeline")}</Link></> : t("verify.doneForPatient")}</p>
      )}
      {d.status === "verified" && !done && <p className="ok-note">{t("docpage.verified")}</p>}
      {d.status === "rejected" && <p className="notice">{t("docpage.rejected")}</p>}
      {review?.duplicate_of && (
        <p className="notice" role="note">{t("docpage.duplicate")} {toTimeline && <Link to={`/patient/documents/${review.duplicate_of}`}>{t("docpage.duplicateLink")}</Link>}</p>
      )}
      <div className="verify">
        <Viewer api={api} doc={d} focus={focus} />
        {d.status === "verified" ? ex?.text?.[lang] && <CheckedText text={ex.text[lang]} /> : d.status !== "rejected" && (
          <section aria-labelledby="check-title">
            <h2 id="check-title">{t("reading.title")}</h2>
            {!typed && <ReadingSteps status={d.status} empty={empty} />}
            {waiting && <p className="notice" role="status">{t(d.status === "uploaded" ? "docpage.uploaded" : "docpage.extracting")}</p>}
            {failed && <p className="error-note" role="alert">{t(empty ? "docpage.nothingRead" : "docpage.failed")}</p>}
            {waiting && <div className="actions"><button type="button" onClick={reload}>{t("docpage.refresh")}</button>{type}</div>}
            {d.status === "extraction_failed" && (
              <div className="actions">
                <button type="button" className="btn-primary" onClick={() => act(`/documents/${id}/retry-extraction`)}>{t("docpage.retry")}</button>{type}
              </div>
            )}
            {review?.cloud_ai && !typed && (!review.reading || noMedicine) && (
              // how the paper could be read better (R10)
              <p className="notice" role="note">{review.cloud_ai.opted_in ? t(review.cloud_ai.available ? "reading.failed" : "reading.unavailable")
                : <>{t("reading.off")} {toTimeline && <Link to="/patient/consent?tab=past">{t("reading.offLink")}</Link>}</>}</p>
            )}
            {review ? <ReadingCheck key={`${review.reading?.version}-${review.extraction?.version}`} doc={d} data={review} onFocus={setFocus}
                                    onReread={() => act(`/documents/${id}/retry-extraction`)} onDone={() => { setDone(true); reload(); }} />
              : d.status === "needs_review" && (extraction.error ? <ErrorNote error={extraction.error} /> : <Loading />)}
          </section>
        )}
      </div>
    </>
  );
}
