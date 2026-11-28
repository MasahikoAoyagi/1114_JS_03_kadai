// ======================================================================
//  Yakushima Route Planner - script_memo.js
//  ★プレゼン用の目印★「【localStorage】」と書いた箇所が、保存・読み込み・削除の処理です。
// ======================================================================


// ----- 1. 設定（書き換えない値） -----
const STORAGE_KEY = "travelPoints";   // 【localStorage】目的地リストを保存するキー
const COURSE_KEY = "travelCourse";    // 【localStorage】作成したコースを保存するキー

const YAKUSHIMA_CENTER = [30.345, 130.53];                    // 屋久島の中心 [緯度, 経度]
const YAKUSHIMA_BOUNDS = [[30.20, 130.33], [30.50, 130.73]];  // 屋久島を囲む四角 [[南西], [北東]]

// 屋久島の主な名所（クリックした場所が近ければ、この名前で記録する）※座標はデモ用の目安
const SPOTS = [
    { name: "屋久島空港", lat: 30.3856, lng: 130.6590 },
    { name: "宮之浦港", lat: 30.4277, lng: 130.5703 },
    { name: "安房港", lat: 30.3109, lng: 130.6538 },
    { name: "白谷雲水峡", lat: 30.3766, lng: 130.5891 },
    { name: "縄文杉", lat: 30.3586, lng: 130.5317 },
    { name: "宮之浦岳", lat: 30.3358, lng: 130.5047 },
    { name: "ヤクスギランド", lat: 30.3043, lng: 130.5786 },
    { name: "紀元杉", lat: 30.3123, lng: 130.5528 },
    { name: "屋久杉自然館", lat: 30.3021, lng: 130.6145 },
    { name: "千尋の滝", lat: 30.2557, lng: 130.5813 },
    { name: "平内海中温泉", lat: 30.2390, lng: 130.5543 },
    { name: "大川の滝", lat: 30.2733, lng: 130.4285 },
    { name: "西部林道", lat: 30.3315, lng: 130.3940 },
    { name: "永田いなか浜", lat: 30.4026, lng: 130.4342 },
    { name: "屋久島灯台", lat: 30.4370, lng: 130.4180 },
    { name: "志戸子ガジュマル園", lat: 30.4383, lng: 130.5197 }
];


// ----- 2. 状態（アプリが今持っているデータ） -----
// points：クリックした順の目的地  例）[{ id, lat, lng, timestamp, name }, ...]
// course：完了ボタンで作った「最短でめぐる順番」のコース（作る前は空）
let points = [];
let course = [];
let markers = [];       // 地図上のピン
let routeLine = null;   // ルートの線
let storageOK = true;   // localStorage が使えるかどうか


// ----- 3. HTMLの要素を取得（jQueryの $("#id") と同じ役割） -----
const intro = document.getElementById("intro");
const timeline = document.getElementById("timeline");
const empty = document.getElementById("empty");
const pointCount = document.getElementById("point-count");
const schedule = document.getElementById("schedule");
const scheduleList = document.getElementById("schedule-list");
const scheduleTotal = document.getElementById("schedule-total");
const toast = document.getElementById("toast");


// ----- 4. 地図の準備（Leaflet） -----
// 最初は世界全体を表示しておく（地球儀の後ろに隠れている）
const map = L.map("map").setView([25, 135], 3);

L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors"
}).addTo(map);

// 名所を灰色の小さな丸で表示。マウスを乗せると名前が出る（bindTooltip）
for (let i = 0; i < SPOTS.length; i++) {
    L.circleMarker([SPOTS[i].lat, SPOTS[i].lng], {
        radius: 6, color: "#6b7280", weight: 2, fillColor: "#fff", fillOpacity: 1
    }).bindTooltip(SPOTS[i].name).addTo(map);
}


// ======================================================================
// 5. 【localStorage】保存・読み込み
// ======================================================================
function save() {
    if (storageOK === false) return;
    // 【try / catch】エラーが起きてもアプリが止まらないようにする仕組み
    try {
        // localStorage は「文字列」しか保存できないので、JSON.stringify で配列を文字列に変換する
        localStorage.setItem(STORAGE_KEY, JSON.stringify(points));   // ★保存
        localStorage.setItem(COURSE_KEY, JSON.stringify(course));    // ★保存
        console.log("【localStorage】保存しました", points, course);
    } catch (error) {
        storageOK = false;
        showToast("この環境では保存できません（再読み込みで消えます）");
    }
}

function load(key) {
    try {
        const text = localStorage.getItem(key);   // ★読み込み（無ければ null）
        if (text === null) return [];
        return JSON.parse(text);                  // 文字列 → 配列 に戻す
    } catch (error) {
        storageOK = false;
        return [];
    }
}


// ======================================================================
// 6. 目的地を追加する
// ======================================================================
function addPoint(latlng) {
    const spot = findSpot(latlng);   // 近くに名所があるか探す
    const now = Date.now();          // 今の時刻（ミリ秒）。毎回ちがう数字なので ID にも使う

    points.push({
        id: now,
        lat: spot ? spot.lat : latlng.lat,    // 名所なら名所の座標にそろえる
        lng: spot ? spot.lng : latlng.lng,
        timestamp: now,
        name: spot ? spot.name : "Point " + (points.length + 1)
    });

    course = [];   // 目的地が変わったので、作ったコースはいったんリセット
    save();        // 【localStorage】変更したら、すぐ保存！
    render();
}

// クリックした場所から 1km 以内で一番近い名所を返す（無ければ null）
function findSpot(latlng) {
    let best = null;
    let bestDistance = 1000;   // 1000m = 1km
    for (let i = 0; i < SPOTS.length; i++) {
        const d = map.distance(latlng, [SPOTS[i].lat, SPOTS[i].lng]);   // 2点間の距離(m)
        if (d < bestDistance) {
            best = SPOTS[i];
            bestDistance = d;
        }
    }
    return best;
}


// ======================================================================
// 7. 完了ボタン：最短でめぐるコースを作る
// ======================================================================
// 2地点間の距離（メートル）
function distance(a, b) {
    return map.distance([a.lat, a.lng], [b.lat, b.lng]);
}

function makeCourse() {
    // 【考え方】最初の目的地から出発し、「まだ行っていない中で一番近い場所」へ順に進む
    const rest = points.slice();     // slice()：配列のコピーを作る（元の points は変えない）
    const order = [rest.shift()];    // shift()：配列の先頭を取り出す → 出発地

    while (rest.length > 0) {
        const last = order[order.length - 1];   // 今いる場所
        let nearest = 0;
        for (let i = 1; i < rest.length; i++) {
            if (distance(last, rest[i]) < distance(last, rest[nearest])) {
                nearest = i;
            }
        }
        order.push(rest.splice(nearest, 1)[0]);   // splice()：配列から1件取り出す
    }

    // 移動手段と所要時間を決めて、スケジュールを作る（9:00出発・各地で60分滞在）
    let clock = 9 * 60;   // 時刻を「0時からの分」で数える（9:00 = 540分）
    course = [];
    for (let i = 0; i < order.length; i++) {
        let move = null;
        if (i > 0) {
            // 道は曲がっているので、直線距離の1.3倍を道のりの目安にする
            const km = distance(order[i - 1], order[i]) / 1000 * 1.3;
            const mode = km < 2 ? "徒歩" : "車";          // 2km未満は徒歩、それ以上は車
            const speed = mode === "徒歩" ? 4 : 30;        // 時速（km）
            const minutes = Math.max(5, Math.round(km / speed * 60));
            move = { mode: mode, minutes: minutes, km: km.toFixed(1) };
            clock = clock + minutes;
        }
        course.push({ name: order[i].name, lat: order[i].lat, lng: order[i].lng, arrive: clock, move: move });
        clock = clock + 60;   // 滞在時間
    }
}


// ======================================================================
// 8. 画面を描く（データ → 画面。追加・復元・リセットのどれもこれを呼ぶだけ）
// ======================================================================
function render() {
    // コースがあればコース順、なければクリック順で表示する
    const list = course.length > 0 ? course : points;

    // --- ピン ---
    for (let i = 0; i < markers.length; i++) map.removeLayer(markers[i]);
    markers = [];
    for (let i = 0; i < list.length; i++) {
        const icon = L.divIcon({ className: "", html: `<div class="pin">${i + 1}</div>`, iconSize: [28, 28] });
        markers.push(L.marker([list[i].lat, list[i].lng], { icon: icon }).bindPopup(list[i].name).addTo(map));
    }

    // --- 線（コース作成前は灰色の点線、作成後は緑の実線） ---
    if (routeLine !== null) map.removeLayer(routeLine);
    routeLine = null;
    if (list.length >= 2) {
        const latlngs = list.map(function (p) { return [p.lat, p.lng]; });
        const style = course.length > 0
            ? { color: "#15803d", weight: 5 }
            : { color: "#6b7280", weight: 3, dashArray: "6 8" };
        routeLine = L.polyline(latlngs, style).addTo(map);
    }

    // --- タイムライン（下のコントローラー） ---
    pointCount.textContent = points.length;
    empty.classList.toggle("hidden", points.length > 0);
    timeline.innerHTML = "";
    points.forEach(function (p) {
        const li = document.createElement("li");
        li.className = "card";
        li.innerHTML = `
            <p class="card-name">${p.name}</p>
            <p class="card-time">${formatTime(p.timestamp)}</p>
            <p class="card-latlng">${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}</p>`;
        // カードをクリックすると、その場所へ地図がなめらかに移動する
        li.addEventListener("click", function () {
            map.flyTo([p.lat, p.lng], 14);
        });
        timeline.appendChild(li);
    });

    // --- スケジュール（右側） ---
    schedule.classList.toggle("hidden", course.length === 0);
    scheduleList.innerHTML = "";
    let moveTotal = 0;
    course.forEach(function (c, i) {
        if (c.move) {
            moveTotal = moveTotal + c.move.minutes;
            scheduleList.innerHTML += `<li class="move">↓ ${c.move.mode} 約${c.move.minutes}分（${c.move.km}km）</li>`;
        }
        scheduleList.innerHTML += `
            <li class="stop">
                <p class="stop-time">${formatClock(c.arrive)} 着 ・ 滞在60分</p>
                <p class="stop-name">${i + 1}. ${c.name}</p>
            </li>`;
    });
    scheduleTotal.textContent = `${course.length}か所 ・ 移動 合計 約${moveTotal}分`;
}


// ----- 時刻の表示形式 -----
// タイムスタンプ → "HH:MM:SS"（padStart(2, "0")：2桁になるよう先頭に0を足す）
function formatTime(timestamp) {
    const d = new Date(timestamp);
    return String(d.getHours()).padStart(2, "0") + ":" +
        String(d.getMinutes()).padStart(2, "0") + ":" +
        String(d.getSeconds()).padStart(2, "0");
}

// 0時からの分 → "HH:MM"（例：570 → "09:30"）
function formatClock(minutes) {
    return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
}

// 画面上部に3秒だけお知らせを出す
function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    setTimeout(function () { toast.classList.remove("show"); }, 3000);
}


// ======================================================================
// 9. イベント（クリックされた時の処理）
// ======================================================================

// 地球儀をクリック → 地球儀を消して、屋久島へ飛ぶ
intro.addEventListener("click", function () {
    intro.classList.add("fade");
    setTimeout(function () { intro.classList.add("hidden"); }, 800);

    map.flyTo(YAKUSHIMA_CENTER, 11, { duration: 3 });   // 3秒かけて飛んでいく
    // 到着したら(moveend)、屋久島の外へは動かせない・縮小しすぎないようにする
    map.once("moveend", function () {
        map.setMaxBounds(YAKUSHIMA_BOUNDS);
        map.setMinZoom(10);
    });
});

// 地図をクリック → 目的地を追加
map.on("click", function (e) {
    addPoint(e.latlng);
});

// 完了ボタン → コースを作って表示
document.getElementById("done-btn").addEventListener("click", function () {
    if (points.length < 2) {
        showToast("目的地を2か所以上選んでください");
        return;
    }
    makeCourse();
    save();   // 【localStorage】作ったコースも保存！（再読み込みしても残る）
    render();
    map.fitBounds(routeLine.getBounds(), { padding: [40, 40] });   // コース全体が見えるように
});

// やり直しボタン → すべて消す
document.getElementById("reset-btn").addEventListener("click", function () {
    if (confirm("目的地とコースをすべて削除します。よろしいですか？") === false) return;
    try {
        localStorage.removeItem(STORAGE_KEY);   // 【localStorage】★削除
        localStorage.removeItem(COURSE_KEY);    // 【localStorage】★削除
    } catch (error) {
        console.warn("削除できませんでした", error);
    }
    points = [];
    course = [];
    render();
    showToast("すべてリセットしました");
});

// 共有ボタン → 今回はボタンのみ（設計の説明を表示）
// 【今後の設計】各目的地を Google カレンダーの予定作成URL
//   https://calendar.google.com/calendar/render?action=TEMPLATE&text=場所名&dates=開始/終了
//   に組み立てて開くことで、スケジュールをカレンダーに登録できるようにする予定
document.getElementById("share-btn").addEventListener("click", function () {
    alert("Googleカレンダーへの共有は今後実装予定です。\nコースの各目的地を、カレンダーの予定として登録できるようにします。");
});


// ======================================================================
// 10. 初期化：【localStorage】から読み込んで、画面を復元する
// ======================================================================
points = load(STORAGE_KEY);
course = load(COURSE_KEY);

// 屋久島の範囲外のデータ（前のアプリで保存した渋谷のデータなど）は除く
// filter()：条件に合うものだけを残した新しい配列を作る
const area = L.latLngBounds(YAKUSHIMA_BOUNDS);
points = points.filter(function (p) { return area.contains([p.lat, p.lng]); });
course = course.filter(function (c) { return area.contains([c.lat, c.lng]); });
render();
if (points.length > 0) {
    showToast(`localStorageから ${points.length} 件の目的地を復元しました`);
}
