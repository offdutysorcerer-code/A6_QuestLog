const sheetEl = document.getElementById("sheet");
const saveBtn = document.getElementById("saveBtn");
const cellMenu = document.getElementById("cellMenu");
const imageInput = document.getElementById("imageInput");
const imageModal = document.getElementById("imageModal");
const modalImage = document.getElementById("modalImage");

const STORAGE_KEY = "a6_questlog_sheet_v5";

const TIME_COL_WIDTH = 96;
const DATA_COL_WIDTH = 160;
const ADD_COL_WIDTH = 56;

let selectedCellKey = null;
let data = loadData() || createDefaultData();

function createDefaultData() {
  return {
    rows: [
      createTimeRow("09:00"),
      createTimeRow("09:45"),
      createTimeRow("10:11")
    ],
    columns: [
      createColumn("描述", "description"),
      createColumn("補充", "multi")
    ],
    cells: {}
  };
}

function createTimeRow(time = getCurrentTime()) {
  return {
    id: crypto.randomUUID(),
    time
  };
}

function createColumn(title = "", type = "multi") {
  return {
    id: crypto.randomUUID(),
    title,
    type
  };
}

function getCurrentTime() {
  return new Date().toTimeString().slice(0, 5);
}

function getCellKey(rowId, colId) {
  return `${rowId}__${colId}`;
}

function getCell(rowId, colId) {
  const key = getCellKey(rowId, colId);

  if (!data.cells[key]) {
    data.cells[key] = {
      text: "",
      images: [],
      tags: []
    };
  }

  return data.cells[key];
}

function render() {
  sheetEl.innerHTML = "";

  sheetEl.style.gridTemplateColumns =
    `${TIME_COL_WIDTH}px repeat(${data.columns.length}, ${DATA_COL_WIDTH}px) ${ADD_COL_WIDTH}px`;

  renderHeaderRow();
  renderTimeRows();
  renderAddTimeRow();
}

function renderHeaderRow() {
  addCell("cell header-cell", "時間");

  data.columns.forEach((col) => {
    const cell = addCell("cell header-cell", col.title);
    cell.contentEditable = true;

    cell.addEventListener("input", () => {
      col.title = cell.textContent.trim();
      saveData();
    });
  });

  const addColumnBtn = addCell("cell add-col-cell", "+");
  addColumnBtn.title = "新增欄";
  addColumnBtn.addEventListener("click", addColumn);
}

function renderTimeRows() {
  data.rows.forEach((row) => {
    const timeCell = addCell("cell time-cell", row.time);
    timeCell.title = "點擊設定時間";
    timeCell.addEventListener("click", () => editTime(row));

    data.columns.forEach((col) => {
      const cellData = getCell(row.id, col.id);

      if (col.type === "description") {
        renderDescriptionCell(cellData);
      } else {
        renderMultiCell(row.id, col.id, cellData);
      }
    });

    const addRowBtn = addCell("cell add-row-cell", "+");
    addRowBtn.title = "在下方新增行";
    addRowBtn.addEventListener("click", () => addRowAfter(row.id));
  });
}

function renderDescriptionCell(cellData) {
  const cell = addCell("cell desc-cell", cellData.text);
  cell.contentEditable = true;

  cell.addEventListener("input", () => {
    cellData.text = cell.textContent.trim();
    saveData();
  });
}

function renderMultiCell(rowId, colId, cellData) {
  const cell = addCell("cell content-cell", "");
  cell.dataset.rowId = rowId;
  cell.dataset.colId = colId;

  renderCellContent(cell, cellData);

  cell.addEventListener("click", (event) => {
    if (event.target.classList.contains("thumb")) return;
    openCellMenu(cell, rowId, colId);
  });
}

function renderAddTimeRow() {
  const addTimeBtn = addCell("cell add-row-cell", "+");
  addTimeBtn.title = "新增時間行";
  addTimeBtn.addEventListener("click", addTimeRow);

  data.columns.forEach(() => {
    addCell("cell empty-add-cell", "");
  });

  addCell("cell empty-add-cell", "");
}

function addCell(className, text) {
  const div = document.createElement("div");
  div.className = className;
  div.textContent = text;
  sheetEl.appendChild(div);
  return div;
}

function renderCellContent(cell, cellData) {
  cell.innerHTML = "";

  if (cellData.images.length > 0) {
    const img = document.createElement("img");
    img.className = "thumb";
    img.src = cellData.images[0];
    img.addEventListener("click", () => openImageModal(img.src));
    cell.appendChild(img);
  }

  if (cellData.text) {
    const text = document.createElement("div");
    text.className = "cell-text";
    text.textContent = cellData.text;
    cell.appendChild(text);
  }

  if (cellData.tags.length > 0) {
    const tags = document.createElement("div");
    tags.className = "tags";

    cellData.tags.forEach((tag) => {
      const span = document.createElement("span");
      span.className = "tag";
      span.textContent = tag;
      tags.appendChild(span);
    });

    cell.appendChild(tags);
  }
}

function editTime(row) {
  const value = prompt("設定時間，格式 HH:mm", row.time || getCurrentTime());
  if (!value) return;

  row.time = value;
  saveData();
  render();
}

function openCellMenu(cell, rowId, colId) {
  selectedCellKey = getCellKey(rowId, colId);

  document.querySelectorAll(".cell").forEach((el) => {
    el.classList.remove("selected");
  });

  cell.classList.add("selected");

  const rect = cell.getBoundingClientRect();
  cellMenu.style.left = `${rect.left}px`;
  cellMenu.style.top = `${rect.bottom + 4}px`;
  cellMenu.classList.remove("hidden");
}

cellMenu.addEventListener("click", (event) => {
  const action = event.target.dataset.action;
  if (!action || !selectedCellKey) return;

  const cellData = data.cells[selectedCellKey];

  if (action === "text") {
    const value = prompt("輸入文字", cellData.text || "");
    if (value !== null) cellData.text = value;
  }

  if (action === "image") {
    imageInput.click();
    return;
  }

  if (action === "tags") {
    const value = prompt("輸入標籤，用逗號分隔", cellData.tags.join(", "));
    if (value !== null) {
      cellData.tags = value
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean);
    }
  }

  if (action === "clear") {
    cellData.text = "";
    cellData.images = [];
    cellData.tags = [];
  }

  closeCellMenu();
  saveData();
  render();
});

imageInput.addEventListener("change", () => {
  const file = imageInput.files[0];
  if (!file || !selectedCellKey) return;

  const reader = new FileReader();

  reader.onload = () => {
    data.cells[selectedCellKey].images = [reader.result];
    imageInput.value = "";
    closeCellMenu();
    saveData();
    render();
  };

  reader.readAsDataURL(file);
});

function addRowAfter(rowId) {
  const index = data.rows.findIndex((row) => row.id === rowId);
  data.rows.splice(index + 1, 0, createTimeRow());
  saveData();
  render();
}

function addTimeRow() {
  data.rows.push(createTimeRow());
  saveData();
  render();
}

function addColumn() {
  const title = prompt("請輸入欄位名稱", "");
  data.columns.push(createColumn(title || "", "multi"));
  saveData();
  render();
}

function closeCellMenu() {
  cellMenu.classList.add("hidden");
  selectedCellKey = null;
}

function openImageModal(src) {
  modalImage.src = src;
  imageModal.classList.remove("hidden");
}

imageModal.addEventListener("click", () => {
  imageModal.classList.add("hidden");
  modalImage.src = "";
});

saveBtn.addEventListener("click", () => {
  saveData();
  alert("已儲存");
});

document.addEventListener("click", (event) => {
  const clickedMenu = cellMenu.contains(event.target);
  const clickedContentCell = event.target.closest(".content-cell");

  if (!clickedMenu && !clickedContentCell) {
    cellMenu.classList.add("hidden");
  }
});

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function loadData() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;

  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

render();