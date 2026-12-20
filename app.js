const WEBHOOK_URL =
  "https://pdighe.app.n8n.cloud/webhook-test/95306a61-916c-4a84-9ce5-393391659ad3";
const REQUEST_TIMEOUT_MS = 120000;

const $ = (id) => document.getElementById(id);

/* ---------- Contract upload ---------- */

const contractPanel = $("contractPanel");
const dropzone = $("dropzone");
const fileInput = $("fileInput");
const viewer = $("viewer");
const uploadError = $("uploadError");

let contractUrl = null;
let contractFile = null; // the file sent to the webhook with each question

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function showError(message) {
  uploadError.textContent = message;
  uploadError.hidden = !message;
}

// Keeps the header status, file name and action buttons in step with the contract.
function setContractState(file) {
  $("status").classList.toggle("loaded", Boolean(file));
  $("statusText").textContent = file ? "1 contract loaded" : "No contract loaded";
  $("fileName").textContent = file ? file.name : "No file selected";
  $("fileName").title = file ? file.name : "";
  $("fileSize").textContent = file ? formatSize(file.size) : "";
  $("fileActions").hidden = !file;
}

// Checks the file's contents, since a renamed file can still end in .pdf.
async function isPdf(file) {
  const start = await file.slice(0, 1024).text();
  return start.includes("%PDF-");
}

async function loadContract(file) {
  let valid = false;
  try {
    valid = await isPdf(file);
  } catch {
    showError(`"${file.name}" could not be read. Try choosing it again.`);
    return;
  }
  if (!valid) {
    showError(`"${file.name}" is not a PDF. Choose a PDF file.`);
    return;
  }

  showError("");
  if (contractUrl) URL.revokeObjectURL(contractUrl);
  // Set the type explicitly so the browser displays the file, not downloads it.
  contractUrl = URL.createObjectURL(new Blob([file], { type: "application/pdf" }));

  viewer.src = `${contractUrl}#navpanes=0`; // hides the thumbnail sidebar
  viewer.hidden = false;
  dropzone.hidden = true;
  contractFile = file;
  setContractState(file);
}

function removeContract() {
  if (contractUrl) URL.revokeObjectURL(contractUrl);
  contractUrl = null;
  viewer.removeAttribute("src");
  viewer.hidden = true;
  dropzone.hidden = false;
  contractFile = null;
  setContractState(null);
  showError("");
  dropzone.focus();
}

dropzone.addEventListener("click", () => fileInput.click());
$("replaceButton").addEventListener("click", () => fileInput.click());
$("removeButton").addEventListener("click", removeContract);

fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  if (file) loadContract(file);
  fileInput.value = ""; // allows choosing the same file again
});

// Handled on the whole window so a missed drop doesn't navigate away.
window.addEventListener("dragover", (event) => {
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  contractPanel.classList.add("dragging");
});

window.addEventListener("dragleave", (event) => {
  if (!event.relatedTarget) contractPanel.classList.remove("dragging");
});

window.addEventListener("drop", (event) => {
  contractPanel.classList.remove("dragging");
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  const file = event.dataTransfer.files[0];
  if (file) loadContract(file);
});

/* ---------- Chat ---------- */

const messages = $("messages");
const chatForm = $("chatForm");
const chatInput = $("chatInput");
const sendButton = $("sendButton");

function addMessage(role, text, extraClass = "") {
  $("emptyState").hidden = true;
  const bubble = document.createElement("div");
  bubble.className = `message ${role} ${extraClass}`.trim();
  bubble.textContent = text;
  messages.append(bubble);
  messages.scrollTop = messages.scrollHeight;
  return bubble;
}

// Fills an assistant bubble with the answer, its citations and the reasoning.
function renderAnswer(bubble, { response, citation, reasoning }) {
  bubble.replaceChildren();

  const answer = document.createElement("p");
  answer.className = "answer";
  answer.textContent = response;
  bubble.append(answer);

  if (citation.length) {
    const label = document.createElement("p");
    label.className = "detail-label";
    label.textContent = citation.length === 1 ? "Citation" : "Citations";
    const list = document.createElement("ul");
    list.className = "citations";
    for (const text of citation) {
      const item = document.createElement("li");
      item.textContent = text;
      list.append(item);
    }
    bubble.append(label, list);
  }

  if (reasoning) {
    const label = document.createElement("p");
    label.className = "detail-label";
    label.textContent = "Reasoning";
    const text = document.createElement("p");
    text.className = "reasoning";
    text.textContent = reasoning;
    bubble.append(label, text);
  }
}

// Checks the webhook's JSON is the agreed shape; tolerates one wrapping array.
function parseAnswer(data) {
  if (Array.isArray(data)) data = data[0];
  if (typeof data === "string") data = JSON.parse(data);
  if (!data || typeof data.response !== "string") {
    throw new Error("The reply did not include a response.");
  }
  return {
    response: data.response,
    citation: Array.isArray(data.citation) ? data.citation.map(String) : [],
    reasoning: typeof data.reasoning === "string" ? data.reasoning : "",
  };
}

// Sends the contract file and the question to the webhook; returns the parsed answer.
async function getResponse(question, file) {
  const body = new FormData();
  body.append("contract", file, file.name);
  body.append("message", question);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const reply = await fetch(WEBHOOK_URL, {
      method: "POST",
      body,
      signal: controller.signal,
    });
    if (!reply.ok) throw new Error(`The server answered with status ${reply.status}.`);
    return parseAnswer(await reply.json());
  } finally {
    clearTimeout(timer);
  }
}

function describeError(error) {
  if (error.name === "AbortError") return "The request took too long. Try again.";
  if (error instanceof TypeError) {
    return "Could not reach the webhook. Check your connection, and that the n8n workflow is listening.";
  }
  return `Something went wrong. ${error.message}`;
}

let waiting = false;

function updateComposer() {
  sendButton.disabled = waiting || !chatInput.value.trim();
  chatInput.style.height = "auto";
  const borders = chatInput.offsetHeight - chatInput.clientHeight;
  chatInput.style.height = `${chatInput.scrollHeight + borders}px`;
}

async function sendQuestion(question) {
  if (waiting) return;

  // The question stays in the box if there is nothing to send it with.
  if (!contractFile) {
    addMessage("assistant", "Upload a contract first, then ask your question.", "notice");
    return;
  }

  addMessage("user", question);
  chatInput.value = "";
  waiting = true;
  updateComposer();
  chatInput.focus();

  const bubble = addMessage("assistant", "Reviewing the contract…", "pending");
  try {
    renderAnswer(bubble, await getResponse(question, contractFile));
  } catch (error) {
    bubble.textContent = describeError(error);
    bubble.classList.add("notice");
  } finally {
    bubble.classList.remove("pending");
    waiting = false;
    updateComposer();
    messages.scrollTop = messages.scrollHeight;
  }
}

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const question = chatInput.value.trim();
  if (question) sendQuestion(question);
});

chatInput.addEventListener("input", updateComposer);

// Enter sends; Shift+Enter adds a new line.
chatInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});

// Suggested questions in the empty state send straight away.
document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => sendQuestion(chip.textContent));
});

updateComposer();
