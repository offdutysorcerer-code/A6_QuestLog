const STORAGE_KEY = "a6-questlog-state-v4";
const LEGACY_KEY = "a6-questlog-state";
const STATE_VERSION = 4;
const TAG_COLORS = ["#c6e4b5", "#bae6fd", "#fde68a", "#fecaca", "#bfdbfe", "#ddd6fe", "#fed7aa", "#bbf7d0"];

const table = document.querySelector("#quest-table");
const saveStatus = document.querySelector("#save-status");
const jsonFileInput = document.querySelector("#json-file");
const imageFileInput = document.querySelector("#image-file");
const toast = document.querySelector("#toast");
const imageModal = document.querySelector("#image-modal");
const modalImage = document.querySelector("#modal-image");
const modalTitle = document.querySelector("#modal-title");
const tagSuggestions = document.querySelector("#tag-suggestions");
const timeModal = document.querySelector("#time-modal");
const timeDateTimeInput = document.querySelector("#time-datetime");

let saveTimer = null;
let pendingImage = null;
let editingTimeEntryId = null;
let closingFromPopState = false;
let state = loadState();

render();

document.querySelector("#export-json").addEventListener("click", exportJson);
document.querySelector("#import-json").addEventListener("click", () => jsonFileInput.click());
document.querySelector("#clear-data").addEventListener("click", clearData);
document.querySelector("#close-modal").addEventListener("click", () => imageModal.close());
document.querySelector("#time-cancel").addEventListener("click", () => timeModal.close());
document.querySelector("#time-confirm").addEventListener("click", confirmTime);
document.querySelector("#time-now").addEventListener("click", () => {
  timeDateTimeInput.value = toDateTimeLocalValue(new Date());
});

jsonFileInput.addEventListener("change", importJson);
imageFileInput.addEventListener("change", importImage);

imageModal.addEventListener("click", (event) => {
  if (event.target !== modalImage && imageModal.open) imageModal.close();
});
timeModal.addEventListener("click", (event) => {
  if (event.target === timeModal) timeModal.close();
});
window.addEventListener("popstate", () => {
  closingFromPopState = true;
  if (imageModal.open) imageModal.close();
  if (timeModal.open) timeModal.close();
  window.setTimeout(() => closingFromPopState = false, 0);
});
imageModal.addEventListener("close", closeModalHistoryState);
timeModal.addEventListener("close", closeModalHistoryState);

function createDefaultState() {
  return {
    version: STATE_VERSION,
    updatedAt: new Date().toISOString(),
    tagCatalog: [],
    entries: [createEntry(9, 0), createEntry(9, 45), createEntry(10, 11)]
  };
}

function createEntry(hour, minute) {
  const date = new Date();
  if (Number.isInteger(hour) && Number.isInteger(minute)) date.setHours(hour, minute, 0, 0);
  return {
    id: `entry_${createId()}`,
    createdAt: new Date().toISOString(),
    dateTime: date.toISOString(),
    description: "",
    supplements: [createSupplement("補充")]
  };
}

function createSupplement(title) {
  return { id: `sup_${createId()}`, title, mode: null, image: null, tags: [], calendar: null };
}

function createId() {
  return window.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY);
  if (!saved) return createDefaultState();
  try {
    const parsed = JSON.parse(saved);
    const migrated = parsed.version === STATE_VERSION ? parsed : migrateLegacyState(parsed);
    validateState(migrated);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    return migrated;
  } catch (error) {
    console.warn(error);
    showToast("資料格式不符，已建立新的空白資料。");
    return createDefaultState();
  }
}

function migrateLegacyState(value) {
  const next = { version: STATE_VERSION, updatedAt: new Date().toISOString(), tagCatalog: value.tagCatalog || [], entries: [] };
  const oldFields = Array.isArray(value.fields) ? value.fields : [];
  const multiFields = oldFields.filter(f => f.type === "multi");
  const descriptionField = oldFields.find(f => f.type === "description") || { id: "description" };
  (value.entries || []).forEach((oldEntry) => {
    const entry = {
      id: oldEntry.id || `entry_${createId()}`,
      createdAt: oldEntry.createdAt || new Date().toISOString(),
      dateTime: oldEntry.dateTime || new Date().toISOString(),
      description: value.cells?.[`${oldEntry.id}:${descriptionField.id}`]?.text || "",
      supplements: []
    };
    multiFields.forEach((field, index) => {
      const oldCell = value.cells?.[`${oldEntry.id}:${field.id}`] || {};
      entry.supplements.push({
        id: `sup_${createId()}`,
        title: field.label || `補充 ${index + 1}`,
        mode: oldCell.mode || null,
        image: oldCell.image || null,
        tags: Array.isArray(oldCell.tags) ? oldCell.tags.map(normalizeTagRecord) : [],
        calendar: oldCell.calendar || null
      });
    });
    if (!entry.supplements.length) entry.supplements.push(createSupplement("補充"));
    next.entries.push(entry);
  });
  if (!next.entries.length) return createDefaultState();
  return next;
}

function validateState(value) {
  if (!value || value.version !== STATE_VERSION || !Array.isArray(value.entries)) throw new Error("Invalid state");
  if (!Array.isArray(value.tagCatalog)) value.tagCatalog = [];
  value.entries.forEach((entry) => {
    entry.id ||= `entry_${createId()}`;
    entry.dateTime ||= new Date().toISOString();
    entry.description ||= "";
    if (!Array.isArray(entry.supplements) || !entry.supplements.length) entry.supplements = [createSupplement("補充")];
    entry.supplements.forEach((sup, index) => normalizeSupplement(sup, index));
  });
}

function normalizeSupplement(sup, index) {
  sup.id ||= `sup_${createId()}`;
  sup.title ||= index === 0 ? "補充" : `補充 ${index + 1}`;
  if (!["image", "calendar", "tags"].includes(sup.mode)) sup.mode = null;
  if (sup.mode === "image") { sup.tags = []; sup.calendar = null; }
  if (sup.mode === "calendar") { sup.image = null; sup.tags = []; sup.calendar ||= { enabled: false }; }
  if (sup.mode === "tags") { sup.image = null; sup.calendar = null; sup.tags = (sup.tags || []).map(normalizeTagRecord); }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveStatus.textContent = "儲存中...";
  saveTimer = setTimeout(saveNow, 160);
}

function saveNow() {
  state.updatedAt = new Date().toISOString();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  saveStatus.textContent = `已儲存 ${formatTime(new Date())}`;
}

function render() {
  table.replaceChildren();
  renderTagSuggestions();
  const list = document.createElement("section");
  list.className = "entry-list";
  state.entries.forEach((entry) => list.append(renderEntry(entry)));
  table.append(list, renderAddEntryButton());
}

function renderTagSuggestions() {
  tagSuggestions.replaceChildren();
  state.tagCatalog.forEach((tag) => {
    const option = document.createElement("option");
    option.value = tag.name;
    tagSuggestions.append(option);
  });
}

function renderEntry(entry) {
  const card = document.createElement("article");
  card.className = "entry-card";

  const header = document.createElement("header");
  header.className = "entry-card-header";
  const timeButton = document.createElement("button");
  timeButton.className = "time-button";
  timeButton.type = "button";
  timeButton.textContent = formatTime(new Date(entry.dateTime));
  timeButton.addEventListener("click", () => editTime(entry.id));
  const remove = document.createElement("button");
  remove.className = "delete-button";
  remove.type = "button";
  remove.title = "刪除紀錄";
  remove.textContent = "×";
  remove.addEventListener("click", () => deleteEntry(entry.id));
  header.append(timeButton, remove);

  const body = document.createElement("div");
  body.className = "entry-card-body";

  const desc = document.createElement("section");
  desc.className = "entry-section description-section";
  desc.innerHTML = '<div class="section-label">描述</div>';
  const textarea = document.createElement("textarea");
  textarea.className = "description-input";
  textarea.value = entry.description || "";
  textarea.placeholder = "輸入描述";
  textarea.addEventListener("input", () => { entry.description = textarea.value; scheduleSave(); });
  desc.append(textarea);

  const multi = document.createElement("section");
  multi.className = "entry-section multi-section";
  multi.innerHTML = '<div class="section-label">補充</div>';
  const blocks = document.createElement("div");
  blocks.className = "multi-block-list";
  entry.supplements.forEach((sup) => blocks.append(renderSupplement(entry, sup)));
  blocks.append(renderAddSupplement(entry));
  multi.append(blocks);

  body.append(desc, multi);
  card.append(header, body);
  return card;
}

function renderSupplement(entry, sup) {
  const block = document.createElement("article");
  block.className = "multi-block";
  if (sup.mode) block.dataset.mode = sup.mode;

  const head = document.createElement("div");
  head.className = "multi-block-header";
  const title = document.createElement("input");
  title.className = "supplement-title";
  title.value = sup.title;
  title.setAttribute("aria-label", "補充標題");
  title.addEventListener("input", () => { sup.title = title.value; scheduleSave(); });
  const del = document.createElement("button");
  del.className = "block-delete";
  del.type = "button";
  del.title = "刪除補充";
  del.textContent = "×";
  del.addEventListener("click", () => deleteSupplement(entry.id, sup.id));
  head.append(title, del);

  const inner = document.createElement("div");
  inner.className = "cell-inner";
  renderSupplementContent(inner, entry, sup);
  block.append(head, inner);
  return block;
}

function renderSupplementContent(inner, entry, sup) {
  if (!sup.mode) {
    const empty = document.createElement("div");
    empty.className = "empty-mode";
    empty.textContent = "選擇一種功能";
    inner.append(empty, renderActions(entry, sup, ["image", "calendar", "tags"]));
    return;
  }
  if (sup.mode === "image") {
    if (sup.image?.dataUrl) {
      const imageButton = document.createElement("button");
      imageButton.className = "image-button";
      imageButton.type = "button";
      const img = document.createElement("img");
      img.className = "image-thumb";
      img.src = sup.image.dataUrl;
      img.alt = sup.image.name || "QuestLog image";
      imageButton.append(img);
      imageButton.addEventListener("click", () => openImage(sup.image));
      const clear = renderClearButton(entry, sup, "刪除圖片");
      inner.append(imageButton, clear);
    } else {
      const empty = document.createElement("div");
      empty.className = "empty-mode";
      empty.textContent = "尚未選擇圖片";
      inner.append(empty, renderActions(entry, sup, ["image", "clear"]));
    }
    return;
  }
  if (sup.mode === "calendar") {
    const calendar = document.createElement("div");
    calendar.className = "calendar-placeholder";
    calendar.textContent = "Google 日曆提醒待開發";
    inner.append(calendar, renderActions(entry, sup, ["clear"]));
    return;
  }
  if (sup.mode === "tags") {
    const tags = document.createElement("div");
    tags.className = "tag-list";
    sup.tags.forEach((tag, index) => tags.append(renderTag(entry, sup, tag, index)));
    inner.append(tags, renderActions(entry, sup, ["tag", "clear"]));
  }
}

function renderActions(entry, sup, actions) {
  const container = document.createElement("div");
  container.className = "cell-actions";
  actions.forEach((action) => {
    const button = document.createElement("button");
    button.className = action === "clear" ? "cell-action mode-danger" : "cell-action";
    button.type = "button";
    if (action === "image") { button.textContent = "圖"; button.title = "插入圖片"; button.addEventListener("click", () => startImageMode(entry.id, sup.id)); }
    if (action === "calendar") { button.textContent = "曆"; button.title = "連結 Google 日曆"; button.addEventListener("click", () => startCalendarMode(entry.id, sup.id)); }
    if (action === "tags") { button.textContent = "標"; button.title = "建立標籤"; button.addEventListener("click", () => startTagsMode(entry.id, sup.id)); }
    if (action === "tag") { button.textContent = "+"; button.title = "新增標籤"; button.addEventListener("click", () => addTag(entry.id, sup.id)); }
    if (action === "clear") { button.textContent = "×"; button.title = "清除功能"; button.addEventListener("click", () => clearSupplementMode(entry.id, sup.id)); }
    container.append(button);
  });
  return container;
}

function renderClearButton(entry, sup, text) {
  const clear = document.createElement("button");
  clear.className = "mode-clear";
  clear.type = "button";
  clear.textContent = text;
  clear.addEventListener("click", () => clearSupplementMode(entry.id, sup.id));
  return clear;
}

function renderTag(entry, sup, tag, tagIndex) {
  const tagRecord = normalizeTagRecord(tag);
  const pill = document.createElement("span");
  pill.className = "tag-pill";
  pill.style.setProperty("--tag-color", tagRecord.color);
  const input = document.createElement("input");
  input.value = tagRecord.name;
  input.setAttribute("list", "tag-suggestions");
  input.setAttribute("aria-label", "標籤");
  input.addEventListener("input", () => {
    const existing = findTagRecord(input.value);
    const preview = existing || { name: input.value, color: tagRecord.color };
    sup.tags[tagIndex] = preview;
    pill.style.setProperty("--tag-color", preview.color);
    scheduleSave();
  });
  input.addEventListener("change", () => { sup.tags[tagIndex] = ensureTagRecord(input.value); scheduleSave(); render(); });
  input.addEventListener("blur", () => { sup.tags[tagIndex] = ensureTagRecord(input.value); scheduleSave(); render(); });
  const remove = document.createElement("button");
  remove.className = "tag-remove";
  remove.type = "button";
  remove.textContent = "×";
  remove.addEventListener("click", () => { sup.tags.splice(tagIndex, 1); scheduleSave(); render(); });
  pill.append(input, remove);
  return pill;
}

function renderAddSupplement(entry) {
  const button = document.createElement("button");
  button.className = "add-supplement-card";
  button.type = "button";
  button.textContent = "+ 新增補充";
  button.addEventListener("click", () => addSupplement(entry.id));
  return button;
}

function renderAddEntryButton() {
  const wrap = document.createElement("div");
  wrap.className = "add-entry-row";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "+ 新增 Block";
  button.addEventListener("click", addEntry);
  wrap.append(button);
  return wrap;
}

function getEntry(entryId) { return state.entries.find((entry) => entry.id === entryId); }
function getSupplement(entryId, supId) { return getEntry(entryId)?.supplements.find((sup) => sup.id === supId); }

function addEntry() {
  state.entries.push(createEntry());
  scheduleSave();
  render();
  setTimeout(() => table.lastElementChild?.scrollIntoView({ block: "end", behavior: "smooth" }), 0);
}

function deleteEntry(entryId) {
  if (state.entries.length <= 1) { showToast("至少需要保留一筆紀錄。"); return; }
  if (!confirm("刪除這筆紀錄？")) return;
  state.entries = state.entries.filter((entry) => entry.id !== entryId);
  scheduleSave();
  render();
}

function addSupplement(entryId) {
  const entry = getEntry(entryId);
  const count = entry.supplements.length + 1;
  entry.supplements.push(createSupplement(count === 1 ? "補充" : `補充 ${count}`));
  scheduleSave();
  render();
}

function deleteSupplement(entryId, supId) {
  const entry = getEntry(entryId);
  if (entry.supplements.length <= 1) { showToast("每筆紀錄至少需要保留一個補充區。"); return; }
  if (!confirm("刪除這個補充區？")) return;
  entry.supplements = entry.supplements.filter((sup) => sup.id !== supId);
  scheduleSave();
  render();
}

function editTime(entryId) {
  const entry = getEntry(entryId);
  editingTimeEntryId = entryId;
  timeDateTimeInput.value = toDateTimeLocalValue(new Date(entry.dateTime));
  showDialogWithHistory(timeModal);
}

function confirmTime() {
  const entry = getEntry(editingTimeEntryId);
  if (!entry) { timeModal.close(); return; }
  const date = new Date(timeDateTimeInput.value);
  if (Number.isNaN(date.getTime())) { showToast("日期時間格式無法讀取。"); return; }
  entry.dateTime = date.toISOString();
  editingTimeEntryId = null;
  timeModal.close();
  scheduleSave();
  render();
}

function startImageMode(entryId, supId) {
  const sup = getSupplement(entryId, supId);
  sup.mode = "image"; sup.image = null; sup.tags = []; sup.calendar = null;
  pendingImage = { entryId, supId };
  imageFileInput.value = "";
  imageFileInput.click();
}

function importImage() {
  const file = imageFileInput.files?.[0];
  if (!file || !pendingImage) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    const sup = getSupplement(pendingImage.entryId, pendingImage.supId);
    if (!sup) return;
    sup.mode = "image";
    sup.image = { name: file.name, mimeType: file.type, dataUrl: reader.result };
    sup.tags = []; sup.calendar = null;
    pendingImage = null;
    scheduleSave();
    render();
  });
  reader.addEventListener("error", () => showToast("圖片讀取失敗。"));
  reader.readAsDataURL(file);
}

function startCalendarMode(entryId, supId) {
  const sup = getSupplement(entryId, supId);
  sup.mode = "calendar"; sup.image = null; sup.tags = []; sup.calendar = { enabled: false };
  scheduleSave(); render(); showToast("Google 日曆提醒將在第二階段開發。");
}

function startTagsMode(entryId, supId) {
  const sup = getSupplement(entryId, supId);
  sup.mode = "tags"; sup.image = null; sup.calendar = null;
  sup.tags = sup.tags?.length ? sup.tags.map(normalizeTagRecord) : [ensureTagRecord("標籤1")];
  scheduleSave(); render();
}

function clearSupplementMode(entryId, supId) {
  if (!confirm("清除這個補充區的功能內容？")) return;
  const sup = getSupplement(entryId, supId);
  sup.mode = null; sup.image = null; sup.tags = []; sup.calendar = null;
  scheduleSave(); render();
}

function addTag(entryId, supId) {
  const sup = getSupplement(entryId, supId);
  sup.mode = "tags";
  if (!Array.isArray(sup.tags)) sup.tags = [];
  sup.tags.push(ensureTagRecord(`標籤${sup.tags.length + 1}`));
  scheduleSave(); render();
}

function normalizeTagRecord(tag) {
  if (tag && typeof tag === "object" && tag.name) return ensureTagRecord(tag.name, tag.color);
  return ensureTagRecord(String(tag || "標籤"));
}

function ensureTagRecord(name, preferredColor) {
  const cleanName = String(name || "").trim() || "標籤";
  const existing = state.tagCatalog.find((tag) => tag.name === cleanName);
  if (existing) return { name: existing.name, color: existing.color };
  const tag = { name: cleanName, color: preferredColor || TAG_COLORS[state.tagCatalog.length % TAG_COLORS.length] };
  state.tagCatalog.push(tag);
  return { ...tag };
}

function findTagRecord(name) {
  const cleanName = String(name || "").trim();
  if (!cleanName) return null;
  const existing = state.tagCatalog.find((tag) => tag.name === cleanName);
  return existing ? { name: existing.name, color: existing.color } : null;
}

function openImage(image) {
  modalTitle.textContent = image.name || "圖片預覽";
  modalImage.src = image.dataUrl;
  modalImage.alt = image.name || "QuestLog image";
  showDialogWithHistory(imageModal);
}

function showDialogWithHistory(dialog) {
  if (!dialog.open) {
    history.pushState({ questLogModal: true }, "");
    dialog.showModal();
  }
}

function closeModalHistoryState() {
  if (!closingFromPopState && history.state?.questLogModal) history.back();
}

function exportJson() {
  saveNow();
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `a6-questlog-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}

function importJson() {
  const file = jsonFileInput.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const parsed = JSON.parse(reader.result);
      const next = parsed.version === STATE_VERSION ? parsed : migrateLegacyState(parsed);
      validateState(next);
      state = next;
      saveNow(); render(); showToast("JSON 已匯入。");
    } catch (error) {
      console.warn(error); showToast("JSON 格式不符，已保留目前資料。");
    } finally {
      jsonFileInput.value = "";
    }
  });
  reader.addEventListener("error", () => showToast("JSON 讀取失敗。"));
  reader.readAsText(file);
}

function clearData() {
  if (!confirm("清空目前 QuestLog 資料？")) return;
  state = createDefaultState();
  localStorage.removeItem(LEGACY_KEY);
  saveNow(); render();
}

function formatTime(date) {
  return new Intl.DateTimeFormat("zh-TW", { hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}

function toDateTimeLocalValue(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

function showToast(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.hidden = true, 2600);
}
