# Contract Review App

A simple web app for asking questions about a contract. Upload a PDF, read it on the left, and chat about it on the right.

## Features

- **PDF upload:** choose a file or drag and drop it. Files that are not real PDFs are rejected.
- **Contract preview:** the PDF is shown next to the chat so you can read along while you ask questions. Both panels scroll independently.
- **Chat with the contract:** each question is sent, together with the PDF, to an n8n webhook. The reply shows the answer, the supporting citations from the contract, and a short explanation of the reasoning.
- **Honest "not found" answers:** if the contract does not contain the answer, the chat says so.
- **Clean, responsive design** in navy and orange.

Built with plain HTML, CSS and JavaScript. No frameworks, no npm, no build step.

## Run it locally

1. Download or clone this repository.
2. Open `index.html` in a modern browser (Chrome, Edge, Firefox or Safari).

That's all. The upload, preview and layout work straight away.

To get answers in the chat, the webhook has to be ready:

1. In n8n, open the workflow's Webhook node and click **Listen for test event**. A test URL accepts one request per click.
2. On the same node, set **Allowed Origins (CORS)** to `*` so the browser is allowed to call it.
3. Upload a PDF, type a question and press **Send**.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `styles.css` | Design and layout |
| `app.js` | Upload, PDF preview, chat and webhook call |

## Configuration

The webhook address is the `WEBHOOK_URL` value at the top of `app.js`. The PDF is sent in a form field named `contract` and the question in a field named `message`. The webhook should reply with JSON in this shape:

```json
{
  "response": "The answer, based only on the contract",
  "citation": ["Section 8.1: the clause that supports the answer"],
  "reasoning": "One or two sentences on how the citations support the answer"
}
```
