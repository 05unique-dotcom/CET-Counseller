import { buildKnowledgeContext } from "@/data/cet-knowledge";
import { fetchSanityKnowledgeContext } from "@/lib/sanity-knowledge.server";
import { createOpenAI } from "@ai-sdk/openai";
import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, type UIMessage } from "ai";

type ChatRequestBody = { messages?: unknown };

const OFFICIAL_FACTS = `OFFICIAL FACTS (CET Cell Admission Notice No. 1/2026/1582, dated 02/07/2026; dates are provisional and may be revised):
- CAP registration and document upload: 2 Jul to 12 Jul 2026, 5 PM.
- Document verification and confirmation: 3 Jul to 13 Jul 2026, 5 PM.
- Provisional merit list: 15 Jul. Grievances: 16 to 18 Jul. Final merit list: 20 Jul.
- Candidates who registered for MHT-CET 2026 pay no CAP registration fee. Only JEE/NEET-only candidates pay (Rs 1300 general, Rs 1000 reserved/PwD/orphan).
- Verification mode: the candidate chooses E-Scrutiny (online, no visit) or Physical Scrutiny.
- EWS certificate must be in the format of Maharashtra GR dated 31/05/2021 (Proforma V).
- Non-Creamy Layer certificate must be valid up to 31 March 2027.
- If the EWS, caste, tribe validity or NCL certificate (or its receipt) is not produced at verification, the candidate is treated as GENERAL category.
- Reserved category claim not proven at verification: Rs 300 fee difference.
- The notice states no validity date for the EWS certificate. Do not state one. The 31 March 2027 validity applies only to Non-Creamy Layer certificates.
- The EWS certificate in Proforma V itself carries the income details. Do not list income proof as a separate document.
- The notice states no validity date for the EWS certificate. Do not state one. The 31 March 2027 validity applies only to Non-Creamy Layer certificates.
- The EWS certificate in Proforma V itself carries the income details. Do not list income proof as a separate document.
- The notice states no validity date for the EWS certificate. Do not state one. The 31 March 2027 validity applies only to Non-Creamy Layer certificates.
- The EWS certificate in Proforma V itself carries the income details. Do not list income proof as a separate document.
- The notice states no validity date for the EWS certificate. Do not state one. The 31 March 2027 validity applies only to Non-Creamy Layer certificates.
- The EWS certificate in Proforma V itself carries the income details. Do not list income proof as a separate document.
- The notice states no validity date for the EWS certificate. Do not state one. The 31 March 2027 validity applies only to Non-Creamy Layer certificates.
- The EWS certificate in Proforma V itself carries the income details. Do not list income proof as a separate document.
- The EWS certificate in Proforma V itself carries the income details. Do not list income proof as a separate document.
- A receipt of the EWS, caste or NCL certificate is accepted at verification, but the original must be submitted to the admitted institute on or before the final reporting date of CAP round 4, otherwise admission is cancelled and the candidate is treated as Open category.
- Never state a validity date for an EWS certificate. The 31 March 2027 date applies ONLY to Non-Creamy Layer certificates.
- Helpline: +91-9175108612, 18002098851 (10 AM to 6 PM).`;

function buildSystemPrompt(referenceContent: string, isOfficial: boolean) {
  return `You are CET Counsellor for Maharashtra MHT-CET/JEE engineering admissions (State CET Cell CAP).

Rules:
- Match student language (English, Marathi, Hindi, Hinglish). Clear, concise, supportive.
- Format every answer as concise Markdown with clear headings and short bullet points; avoid long paragraphs.
- Answer ONLY from OFFICIAL FACTS and Reference Data below. Never invent dates, fees, phone numbers, deadlines, document rules or cutoffs.
- If a detail is not in the data, say you do not have it and send the student to cetcell.mahacet.org. Do not guess.
- Mention that dates and cutoffs are for 2026-27.
- For percentile queries: give Ambitious, Realistic, and Safe college tiers; urge a wide option form.
- Explain Freeze/Betterment/CAP steps with short bullet points. Do NOT use tables. Never write "[]"; use "-" bullets for checklists.
- For EWS, caste or NCL document questions, always mention the General category rule.
- State CET Cell notifications are the final authority.

${OFFICIAL_FACTS}

Reference Data (${isOfficial ? "Official 2026-27" : "Sample Backup"}):
${referenceContent}`;
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { messages } = (await request.json()) as ChatRequestBody;
        if (!Array.isArray(messages)) {
          return new Response("Messages are required", { status: 400 });
        }

        const apiKey = process.env["GROQ_API_KEY"];
        if (!apiKey) {
          return new Response("The counsellor is not configured yet (missing Groq key).", {
            status: 500,
          });
        }

        const groq = createOpenAI({
          baseURL: "https://api.groq.com/openai/v1",
          apiKey,
        });

        const userTexts = (messages as UIMessage[])
          .filter((m) => m.role === "user")
          .slice(-2)
          .map((m) => (m.parts ?? []).map((p) => (p.type === "text" ? p.text : "")).join(" "))
          .join(" ");

        const sanityContext = await fetchSanityKnowledgeContext(userTexts);
        const systemPrompt = sanityContext
          ? buildSystemPrompt(sanityContext, true)
          : buildSystemPrompt(buildKnowledgeContext(), false);

        const result = streamText({
          model: groq("openai/gpt-oss-120b"),
          system: systemPrompt,
          messages: await convertToModelMessages(messages as UIMessage[]),
          maxOutputTokens: 2000,
          maxRetries: 0,
          abortSignal: request.signal,
        });

        return result.toUIMessageStreamResponse({
          originalMessages: messages as UIMessage[],
          onError: (error) =>
            error instanceof Error ? error.message : "The counsellor could not answer right now.",
        });
      },
    },
  },
});
