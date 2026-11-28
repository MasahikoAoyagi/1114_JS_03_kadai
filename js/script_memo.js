// ======================================================================
//  Yakushima Route Planner - script_memo.js
//  ★プレゼン用の目印★「【localStorage】」と書いた箇所が、保存・読み込み・削除の処理です。
// ======================================================================


// ----- 1. 設定（書き換えない値） -----
const STORAGE_KEY = "travelPoints";   // 【localStorage】目的地リストを保存するキー
const COURSE_KEY = "travelCourse";    // 【localStorage】作成したコースを保存するキー

const YAKUSHIMA_CENTER = [30.345, 130.53];                    // 屋久島の中心 [緯度, 経度]
const YAKUSHIMA_BOUNDS = [[30.20, 130.33], [30.50, 130.73]];  // 屋久島を囲む四角 [[南西], [北東]]

// 屋久島の主な名所（地図上に灰色の丸で表示。名前を調べられなかった時の予備にも使う）
const SPOTS = [
    { name: "屋久島空港", lat: 30.3856, lng: 130.6590 },
    { name: "宮之浦港", lat: 30.4277, lng: 130.5703 },
    { name: "安房港", lat: 30.3109, lng: 130.6538 },
    { name: "屋久島大社", lat: 30.4153, lng: 130.5903 },
    { name: "白谷雲水峡", lat: 30.3766, lng: 130.5891 },
    { name: "縄文杉", lat: 30.3586, lng: 130.5317 },
    { name: "宮之浦岳", lat: 30.3358, lng: 130.5047 },
    { name: "ヤクスギランド", lat: 30.3043, lng: 130.5786 },
    { name: "紀元杉", lat: 30.3123, lng: 130.5528 },
    { name: "千尋の滝", lat: 30.2557, lng: 130.5813 },
    { name: "平内海中温泉", lat: 30.2390, lng: 130.5543 },
    { name: "大川の滝", lat: 30.2733, lng: 130.4285 },
    { name: "西部林道", lat: 30.3315, lng: 130.3940 },
    { name: "永田いなか浜", lat: 30.4026, lng: 130.4342 },
    { name: "屋久島灯台", lat: 30.4370, lng: 130.4180 }
];


// ----- 2. 状態（アプリが今持っているデータ） -----
// points：クリックした順の目的地  例）[{ id, lat, lng, timestamp, name }, ...]
// course：完了ボタンで作った「最短でめぐる順番」のコース（作る前は空）
let points = [];
let course = [];
let markers = [];       // 地図上のピン
let routeLines = [];    // ルートの線（区間ごとに1本ずつ）
let storageOK = true;   // localStorage が使えるかどうか


// ----- 3. HTMLの要素を取得（jQueryの $("#id") と同じ役割） -----
const intro = document.getElementById("intro");
const timeline = document.getElementById("timeline");
const empty = document.getElementById("empty");
const pointCount = document.getElementById("point-count");
const schedule = document.getElementById("schedule");
const scheduleList = document.getElementById("schedule-list");
const scheduleTotal = document.getElementById("schedule-total");
const doneBtn = document.getElementById("done-btn");
const toast = document.getElementById("toast");


// ----- 4. 地図の準備（Leaflet） -----
const map = L.map("map").setView([25, 135], 3);   // 最初は世界全体（地球儀の後ろに隠れている）

// 【地理院タイル】国土地理院が無料で公開している日本の地図。APIキー不要で、日本の地名・道が詳しい
const gsiMap = L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png", {
    attribution: "<a href='https://maps.gsi.go.jp/development/ichiran.html'>地理院タイル</a>",
    maxZoom: 18
}).addTo(map);

// 【OpenStreetMap】世界中の人が作っているオープンな地図。右上のボタンで切り替えられる
const osmMap = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19
});

// 地図の切り替えボタン（右上）
L.control.layers({ "地理院地図": gsiMap, "OpenStreetMap": osmMap }).addTo(map);

// 名所を灰色の小さな丸で表示。マウスを乗せると名前が出る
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
        localStorage.setItem(COURSE_KEY, JSON.stringify(course));    // ★保存（道路のルートも一緒に）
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
// 6. 目的地を追加して、場所の名前を調べる
// ======================================================================
function addPoint(latlng) {
    const now = Date.now();   // 今の時刻（ミリ秒）。毎回ちがう数字なので ID にも使う
    const point = {
        id: now,
        lat: latlng.lat,
        lng: latlng.lng,
        timestamp: now,
        name: "Point " + (points.length + 1)   // まずは仮の名前
    };
    points.push(point);
    course = [];   // 目的地が変わったので、作ったコースはいったんリセット
    save();        // 【localStorage】変更したら、すぐ保存！
    render();

    findPlaceName(point);   // 本当の名前を調べて、わかったら書き換える
}

// 【API とは？】他のサービスの機能を、URLにアクセスするだけで使わせてもらう仕組み。
// 【Nominatim（ノミナティム）】OpenStreetMap の無料サービス。緯度経度を送ると「そこにある場所の名前」を返してくれる
//   ※1秒に1回までのルール。クリックごとに1回だけ使うので問題なし
// 【async / await】ネットの返事を待つ間も画面を固めずに、返事が来てから続きを実行するための書き方
async function findPlaceName(point) {
    let name = "";
    try {
        const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=ja&lat=${point.lat}&lon=${point.lng}`;
        const response = await fetch(url);   // fetch：URLにアクセスして返事をもらう
        const data = await response.json();  // 返事（JSON文字列）をオブジェクトに変換
        // 「町」や「道路」の名前は目的地らしくないので使わない
        if (data.name && data.category !== "boundary" && data.category !== "highway" && data.category !== "place") {
            name = data.name;
        }
    } catch (error) {
        console.warn("名前を調べられませんでした（オフライン等）", error);
    }

    // 見つからなければ、近く（500m以内）の名所の名前を使う
    if (name === "") {
        for (let i = 0; i < SPOTS.length; i++) {
            if (map.distance([point.lat, point.lng], [SPOTS[i].lat, SPOTS[i].lng]) < 500) {
                name = SPOTS[i].name;
            }
        }
    }

    if (name !== "") {
        point.name = name;
        save();   // 【localStorage】名前が変わったので保存し直す
        render();
    }
}


// ======================================================================
// 7. 完了ボタン：最短でめぐるコースを作り、実際の道でルートを引く
// ======================================================================
// 2地点間の直線距離（メートル）
function distance(a, b) {
    return map.distance([a.lat, a.lng], [b.lat, b.lng]);
}

// 【OSRM】道路データから最短ルートを計算してくれる無料のルート検索サービス
//   徒歩なら歩道、車なら車道を通る、実際の最短ルート（座標の並び）・距離・時間を返してくれる
async function fetchRoute(a, b, mode) {
    const profile = mode === "徒歩" ? "routed-foot/route/v1/foot" : "routed-car/route/v1/driving";
    // OSRM は「経度,緯度」の順番で書くルール（Leafletと逆なので注意）
    const url = `https://routing.openstreetmap.de/${profile}/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`;
    try {
        const response = await fetch(url);
        const data = await response.json();
        if (data.code !== "Ok") return null;
        const route = data.routes[0];
        return {
            // 返ってくる座標は [経度, 緯度] なので、[緯度, 経度] に並べ替える
            path: route.geometry.coordinates.map(function (c) { return [c[1], c[0]]; }),
            km: (route.distance / 1000).toFixed(1),
            minutes: Math.max(1, Math.round(route.duration / 60))
        };
    } catch (error) {
        return null;   // オフライン等で失敗
    }
}

async function makeCourse() {
    // ① 順番を決める：「今いる場所から、まだ行っていない一番近い場所へ進む」をくり返す
    const rest = points.slice();     // slice()：配列のコピーを作る（元の points は変えない）
    const order = [rest.shift()];    // shift()：配列の先頭を取り出す → 出発地
    while (rest.length > 0) {
        const last = order[order.length - 1];
        let nearest = 0;
        for (let i = 1; i < rest.length; i++) {
            if (distance(last, rest[i]) < distance(last, rest[nearest])) nearest = i;
        }
        order.push(rest.splice(nearest, 1)[0]);   // splice()：配列から1件取り出す
    }

    // ② 区間ごとに移動手段を決めて、実際の道のルートを取得（9:00出発・各地で60分滞在）
    let clock = 9 * 60;   // 時刻を「0時からの分」で数える（9:00 = 540分）
    const newCourse = [];
    for (let i = 0; i < order.length; i++) {
        let move = null;
        if (i > 0) {
            const a = order[i - 1];
            const b = order[i];
            const mode = distance(a, b) < 1500 ? "徒歩" : "車";   // 1.5km未満は徒歩、それ以上は車
            move = await fetchRoute(a, b, mode);
            if (move === null) {
                // 取得できなかった時は、直線距離から目安を計算（線は直線のまま）
                const km = distance(a, b) / 1000 * 1.3;
                move = { path: null, km: km.toFixed(1), minutes: Math.round(km / (mode === "徒歩" ? 4 : 30) * 60) };
            }
            move.mode = mode;
            clock = clock + move.minutes;
        }
        newCourse.push({ name: order[i].name, lat: order[i].lat, lng: order[i].lng, arrive: clock, move: move });
        clock = clock + 60;   // 滞在時間
    }
    course = newCourse;
}


// ======================================================================
// 8. 画面を描く（データ → 画面。追加・復元・リセットのどれもこれを呼ぶだけ）
// ======================================================================
function render() {
    const list = course.length > 0 ? course : points;   // コースがあればコース順で表示

    // --- ピン ---
    for (let i = 0; i < markers.length; i++) map.removeLayer(markers[i]);
    markers = [];
    for (let i = 0; i < list.length; i++) {
        const icon = L.divIcon({ className: "", html: `<div class="pin">${i + 1}</div>`, iconSize: [28, 28] });
        markers.push(L.marker([list[i].lat, list[i].lng], { icon: icon }).bindPopup(list[i].name).addTo(map));
    }

    // --- 線（選択中は灰色の点線の直線、完了後は実際の道に沿った線：徒歩は青、車は緑） ---
    for (let i = 0; i < routeLines.length; i++) map.removeLayer(routeLines[i]);
    routeLines = [];
    for (let i = 1; i < list.length; i++) {
        const move = list[i].move;
        let path = [[list[i - 1].lat, list[i - 1].lng], [list[i].lat, list[i].lng]];
        let style = { color: "#6b7280", weight: 3, dashArray: "6 8" };
        if (move) {
            if (move.path) path = move.path;
            style = { color: move.mode === "徒歩" ? "#2563eb" : "#15803d", weight: 5 };
        }
        routeLines.push(L.polyline(path, style).addTo(map));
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
        li.addEventListener("click", function () { map.flyTo([p.lat, p.lng], 15); });
        timeline.appendChild(li);
    });

    // --- スケジュール（右側） ---
    schedule.classList.toggle("hidden", course.length === 0);
    scheduleList.innerHTML = "";
    let moveTotal = 0;
    course.forEach(function (c, i) {
        if (c.move) {
            moveTotal = moveTotal + c.move.minutes;
            scheduleList.innerHTML += `<li class="move ${c.move.mode === "徒歩" ? "walk" : ""}">↓ ${c.move.mode} 約${c.move.minutes}分（${c.move.km}km）</li>`;
        }
        scheduleList.innerHTML += `
            <li class="stop">
                <p class="stop-time">${formatClock(c.arrive)} 着 ・ 滞在60分</p>
                <p class="stop-name">${i + 1}. ${c.name}</p>
            </li>`;
    });
    scheduleTotal.textContent = `${course.length}か所 ・ 移動 合計 約${moveTotal}分`;
}


// ----- 時刻の表示形式・お知らせ -----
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
    map.once("moveend", function () {                    // 到着したら、屋久島の外へ出られなくする
        map.setMaxBounds(YAKUSHIMA_BOUNDS);
        map.setMinZoom(10);
    });
});

// 地図をクリック → 目的地を追加
map.on("click", function (e) {
    addPoint(e.latlng);
});

// 完了ボタン → コースを作って表示（ルートの取得に数秒かかる）
doneBtn.addEventListener("click", async function () {
    if (points.length < 2) {
        showToast("目的地を2か所以上選んでください");
        return;
    }
    doneBtn.disabled = true;
    doneBtn.textContent = "ルートを計算中…";
    await makeCourse();   // ルートの取得が全部終わるまで待つ
    save();               // 【localStorage】作ったコース（道のルート付き）も保存！
    render();
    map.fitBounds(L.featureGroup(routeLines).getBounds(), { padding: [40, 40] });   // コース全体が見えるように
    doneBtn.disabled = false;
    doneBtn.textContent = "完了（コースを作成）";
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
