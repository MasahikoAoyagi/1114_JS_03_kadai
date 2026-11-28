// ======================================================================
//  Yakushima Route Planner - script_memo.js
//  ★プレゼン用の目印★「【localStorage】」と書いた箇所が、保存・読み込み・削除の処理です。
// ======================================================================


// ----- 1. 設定（書き換えない値） -----
const STORAGE_KEY = "travelPoints";   // 【localStorage】目的地リストを保存するキー
const COURSE_KEY = "travelCourse";    // 【localStorage】作成したコースを保存するキー

// 屋久島だけを囲む四角 [[南西], [北東]]。これより外（種子島など）は表示しない
const YAKUSHIMA_BOUNDS = [[30.21, 130.36], [30.47, 130.69]];

// 屋久島の主な観光スポット（座標は OpenStreetMap のデータより）
// type：種類（丸の色分けに使う） / dir：名前ラベルを丸のどちら側に出すか（重なり防止）
// trail：車では行けず、登山口から歩いて登る場所だけに付ける情報
//   （登山口の名前と位置・片道の登山時間(分)と距離(km)。時間は一般的なガイドの目安）
const SPOTS = [
    { name: "屋久島空港", lat: 30.3875, lng: 130.6568, type: "access", dir: "right" },
    { name: "宮之浦港", lat: 30.4327, lng: 130.5714, type: "access", dir: "top" },
    { name: "安房港", lat: 30.3145, lng: 130.6592, type: "access", dir: "right" },
    { name: "屋久島大社", lat: 30.4153, lng: 130.5903, type: "shrine", dir: "right" },
    { name: "白谷雲水峡", lat: 30.3806, lng: 130.5750, type: "nature", dir: "right" },
    {
        name: "縄文杉", lat: 30.3610, lng: 130.5319, type: "nature", dir: "top",
        trail: {
            name: "荒川登山口", lat: 30.3399, lng: 130.5952, minutes: 300, km: 11,
            note: "3〜11月はマイカー規制。屋久杉自然館から登山バスで荒川登山口へ"
        }
    },
    {
        name: "宮之浦岳", lat: 30.3361, lng: 130.5042, type: "nature", dir: "left",
        trail: { name: "淀川登山口", lat: 30.3005, lng: 130.5320, minutes: 270, km: 8 }
    },
    { name: "ヤクスギランド", lat: 30.3048, lng: 130.5754, type: "nature", dir: "right" },
    { name: "紀元杉", lat: 30.3027, lng: 130.5446, type: "nature", dir: "left" },
    { name: "千尋の滝", lat: 30.2626, lng: 130.5819, type: "nature", dir: "right" },
    {
        name: "モッチョム岳", lat: 30.2567, lng: 130.5642, type: "nature", dir: "left",
        trail: { name: "モッチョム岳登山口", lat: 30.2576, lng: 130.5817, minutes: 180, km: 3 }
    },
    { name: "尾之間温泉", lat: 30.2404, lng: 130.5487, type: "onsen", dir: "bottom" },
    { name: "平内海中温泉", lat: 30.2310, lng: 130.4839, type: "onsen", dir: "bottom" },
    { name: "大川の滝", lat: 30.2996, lng: 130.4135, type: "nature", dir: "right" },
    { name: "屋久島灯台", lat: 30.3921, lng: 130.3800, type: "nature", dir: "right" },
    { name: "永田いなか浜", lat: 30.4096, lng: 130.4354, type: "nature", dir: "top" },
    { name: "志戸子ガジュマル園", lat: 30.4483, lng: 130.5204, type: "nature", dir: "top" },
    { name: "屋久杉自然館", lat: 30.3091, lng: 130.6329, type: "nature", dir: "bottom" }
];

// 種類ごとの丸の色（自然＝緑、温泉＝オレンジ、神社＝赤、交通＝グレー）
const TYPE_COLORS = { nature: "#16a34a", onsen: "#ea580c", shrine: "#dc2626", access: "#4b5563" };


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
// 最初は世界全体（地球儀の後ろに隠れている）
// maxBoundsViscosity: 1.0 → 後で範囲を決めた時に、範囲の端でピタッと止める設定
const map = L.map("map", { maxBoundsViscosity: 1.0 }).setView([25, 135], 3);

// 【Esri World Street Map】地図会社Esriが公開している、Googleマップに近い見やすい地図（APIキー不要）
//   日本語と英語の地名が両方のっていて、観光向き。※URLの順番が {z}/{y}/{x}（yとxが逆）なので注意
const streetMap = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
    attribution: "Tiles &copy; Esri",
    maxZoom: 19
}).addTo(map);

// 【地理院タイル】国土地理院の地図。登山道や地名が詳しい
const gsiMap = L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png", {
    attribution: "<a href='https://maps.gsi.go.jp/development/ichiran.html'>地理院タイル</a>",
    maxZoom: 18
});

// 【OpenStreetMap】世界中の人が作っているオープンな地図
const osmMap = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19
});

// 地図の切り替えボタン（右上）
L.control.layers({ "観光マップ": streetMap, "地理院地図": gsiMap, "OpenStreetMap": osmMap }).addTo(map);

// 観光スポットを「色つきの丸＋名前ラベル」で常に表示する（地図を引いても場所がわかる）
// 【L.divIcon】自分で書いたHTMLをマーカーにできる。丸と名前を1つのマーカーにまとめている
for (let i = 0; i < SPOTS.length; i++) {
    const spot = SPOTS[i];
    const icon = L.divIcon({
        className: "spot " + spot.dir,   // dir（right/left/top/bottom）で名前の位置をCSSで変える
        html: `<span class="spot-dot" style="background-color: ${TYPE_COLORS[spot.type]}"></span>
               <span class="spot-name">${spot.name}</span>`,
        iconSize: [14, 14]                // 丸の大きさ。丸の中心がスポットの位置になる
    });

    // 丸か名前をクリック → そのスポットを目的地に追加
    // （マーカーのクリックは、下の地図のクリックとしては数えられないので二重にならない）
    L.marker([spot.lat, spot.lng], { icon: icon }).addTo(map).on("click", function () {
        addPoint(L.latLng(spot.lat, spot.lng));
    });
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

    // 観光スポットの近く（300m以内）をクリックしたら、そのスポットとして記録する
    const spot = findSpot(latlng, 300);
    if (spot !== null) {
        point.lat = spot.lat;
        point.lng = spot.lng;
        point.name = spot.name;
    }

    points.push(point);
    course = [];   // 目的地が変わったので、作ったコースはいったんリセット
    save();        // 【localStorage】変更したら、すぐ保存！
    render();

    // スポット以外の場所なら、本当の名前を調べて、わかったら書き換える
    if (spot === null) findPlaceName(point);
}

// クリックした場所から maxMeters 以内で一番近いスポットを返す（無ければ null）
function findSpot(latlng, maxMeters) {
    let best = null;
    for (let i = 0; i < SPOTS.length; i++) {
        const d = map.distance(latlng, [SPOTS[i].lat, SPOTS[i].lng]);   // 2点間の距離(m)
        if (d < maxMeters) {
            best = SPOTS[i];
            maxMeters = d;   // もっと近いスポットがあれば、そちらを選ぶため
        }
    }
    return best;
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

    // 見つからなければ、近く（1km以内）の観光スポットの名前を「〇〇付近」として使う
    if (name === "") {
        const spot = findSpot(point, 1000);
        if (spot !== null) name = spot.name + " 付近";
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
            minutes: Math.max(1, Math.round(route.duration / 60)),
            // waypoints：OSRM が「実際に使った出発点・到着点」（一番近い道路の上）と、
            //            クリックした場所からその道路までの距離(m)。山の中だとこの距離が大きくなる
            ends: data.waypoints.map(function (w) {
                return { lat: w.location[1], lng: w.location[0], gap: w.distance };
            })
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

    // ①' 見直し：「途中の i番目〜j番目 の順番を逆にしたら短くなる？」を全部の組み合わせで試し、
    //      短くなるなら入れ替える。短くならなくなるまでくり返す（出発地は動かさない）
    //      例）A→B→C→D で、B→C の順を逆にした A→C→B→D の方が短ければ、そちらにする
    let improved = true;
    while (improved) {
        improved = false;
        for (let i = 1; i < order.length - 1; i++) {
            for (let j = i + 1; j < order.length; j++) {
                const next = order[j + 1];   // j の次の場所（最後なら undefined）
                const before = distance(order[i - 1], order[i]) + (next ? distance(order[j], next) : 0);
                const after = distance(order[i - 1], order[j]) + (next ? distance(order[i], next) : 0);
                if (after < before - 1) {
                    const part = order.slice(i, j + 1).reverse();   // reverse()：配列の順番を逆にする
                    for (let k = 0; k < part.length; k++) order[i + k] = part[k];
                    improved = true;
                }
            }
        }
    }

    // ② 区間ごとの移動（moves：移動手段・時間・距離）を作る
    const newCourse = [];
    for (let i = 0; i < order.length; i++) {
        let moves = [];   // 1つの区間に「車 → 登山」のように複数の移動が入ることがある
        if (i > 0) moves = await makeMoves(order[i - 1], order[i]);
        newCourse.push({ name: order[i].name, lat: order[i].lat, lng: order[i].lng, moves: moves });
    }
    course = newCourse;
}

// その場所が「登山が必要なスポット」なら、登山口の情報（trail）を返す。違えば null
//   名前が同じ時だけでなく、山の近く（1km以内）をクリックした時も、その山として扱う
function getTrail(point) {
    for (let i = 0; i < SPOTS.length; i++) {
        if (!SPOTS[i].trail) continue;
        if (SPOTS[i].name === point.name || distance(point, SPOTS[i]) < 1000) return SPOTS[i].trail;
    }
    return null;
}

// a から b への移動を作る
//   例）縄文杉 → 白谷雲水峡 なら「下山（縄文杉→荒川登山口）→ 車（荒川登山口→白谷雲水峡）」
async function makeMoves(a, b) {
    const moves = [];
    const trailA = getTrail(a);
    const trailB = getTrail(b);

    // ① 出発地が山の上なら、まず登山口まで歩いて下りる（下りは登りの9割の時間）
    let from = a;
    if (trailA) {
        moves.push(await hikeMove("下山", a, trailA, Math.round(trailA.minutes * 0.9), trailA.km));
        from = trailA;
    }

    // ② 道路での移動（目的地が山なら、その登山口まで）
    const to = trailB ? trailB : b;
    let lastHike = null;   // 道路から山の中の目的地まで歩く区間（あれば最後に足す）
    if (distance(from, to) > 50) {
        const mode = distance(from, to) < 1500 ? "徒歩" : "車";   // 1.5km未満は徒歩、それ以上は車
        let move = await fetchRoute(from, to, mode);
        if (move === null) {
            // 取得できなかった時は、直線距離から目安を計算（線は直線のまま）
            const km = distance(from, to) / 1000 * 1.3;
            move = { path: null, km: km.toFixed(1), minutes: Math.round(km / (mode === "徒歩" ? 4 : 30) * 60) };
        } else if (mode === "車") {
            // 道路から300m以上離れた場所（登録していない山の中など）は、
            // 車は一番近い道路まで → そこから先は歩いて登る（下りる）として計算する
            if (move.ends[0].gap > 300) moves.push(await trailWalk("下山", from, move.ends[0]));
            if (move.ends[1].gap > 300) lastHike = await trailWalk("登山", move.ends[1], to);
        }
        move.mode = mode;
        move.goal = trailB ? trailB.name + "まで" : "";
        move.note = trailB && trailB.note ? trailB.note : "";
        moves.push(move);
    }
    if (lastHike) moves.push(lastHike);

    // ③ 目的地が山なら、登山口から歩いて登る
    if (trailB) {
        moves.push(await hikeMove("登山", trailB, b, trailB.minutes, trailB.km));
    }
    return moves;
}

// 登山・下山の移動データを作る（時間と距離はガイドの目安）
//   線は OSRM の徒歩ルート（登山道もある程度入っている）で引く。取れなければ点線の直線
async function hikeMove(mode, from, to, minutes, km) {
    const walk = await fetchRoute(from, to, "徒歩");
    // 大きく遠回りする道しか見つからない時は、登山道が無いと考えて直線にする
    const ok = walk !== null && Number(walk.km) < distance(from, to) / 1000 * 3;
    return { mode: mode, minutes: minutes, km: km, path: ok ? walk.path : [[from.lat, from.lng], [to.lat, to.lng]], goal: "", note: "" };
}

// 登録していない山などで、道路の終わりから目的地まで歩く区間を作る
//   山道は平地よりずっと遅いので「時速2km」で時間を見積もる
async function trailWalk(mode, from, to) {
    const walk = await fetchRoute(from, to, "徒歩");
    const straightKm = distance(from, to) / 1000;
    const ok = walk !== null && Number(walk.km) < straightKm * 3;
    const km = ok ? Number(walk.km) : straightKm * 1.5;   // 道が分からない時は直線の1.5倍で目安
    const path = ok ? walk.path : [[from.lat, from.lng], [to.lat, to.lng]];
    return { mode: mode, minutes: Math.round(km / 2 * 60), km: km.toFixed(1), path: path, goal: "", note: "" };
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
        // zIndexOffset：数字を大きくすると手前に表示される（観光スポットのラベルより前に出す）
        markers.push(L.marker([list[i].lat, list[i].lng], { icon: icon, zIndexOffset: 1000 }).bindPopup(list[i].name).addTo(map));
    }

    // --- 線（選択中は灰色の点線の直線。完了後は 車＝緑・徒歩＝青・登山/下山＝茶色の点線） ---
    for (let i = 0; i < routeLines.length; i++) map.removeLayer(routeLines[i]);
    routeLines = [];
    for (let i = 1; i < list.length; i++) {
        const straight = [[list[i - 1].lat, list[i - 1].lng], [list[i].lat, list[i].lng]];
        if (!list[i].moves) {
            routeLines.push(L.polyline(straight, { color: "#6b7280", weight: 3, dashArray: "6 8" }).addTo(map));
            continue;
        }
        for (let j = 0; j < list[i].moves.length; j++) {
            const m = list[i].moves[j];
            let style = { color: "#15803d", weight: 5 };
            if (m.mode === "徒歩") style = { color: "#2563eb", weight: 5 };
            if (m.mode === "登山" || m.mode === "下山") style = { color: "#92400e", weight: 4, dashArray: "2 8" };
            routeLines.push(L.polyline(m.path ? m.path : straight, style).addTo(map));
        }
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
    let moveTotal = 0;   // 総移動時間（分）
    let kmTotal = 0;     // 総移動距離（km）
    course.forEach(function (c, i) {
        c.moves.forEach(function (m) {
            moveTotal = moveTotal + m.minutes;
            kmTotal = kmTotal + Number(m.km);   // Number()：文字列 "2.5" を数値 2.5 に変換
            let cls = "";                                          // 車：緑（CSSの標準）
            if (m.mode === "徒歩") cls = "walk";                    // 徒歩：青
            if (m.mode === "登山" || m.mode === "下山") cls = "hike";  // 登山：茶色
            scheduleList.innerHTML += `
                <li class="move ${cls}">↓ ${m.mode} 約${formatDuration(m.minutes)}（${m.km}km）${m.goal}
                    ${m.note ? `<span class="move-note">${m.note}</span>` : ""}
                </li>`;
        });
        scheduleList.innerHTML += `<li class="stop"><span class="stop-num">${i + 1}</span>${c.name}</li>`;
    });
    scheduleTotal.innerHTML = `${course.length}か所をめぐる最短ルート<br>
        <strong>総移動距離 ${kmTotal.toFixed(1)}km ・ 総移動時間 約${formatDuration(moveTotal)}</strong>`;
}

// 分 → 「◯時間◯分」の形にする（例：300 → "5時間"、95 → "1時間35分"、40 → "40分"）
function formatDuration(minutes) {
    if (minutes < 60) return minutes + "分";
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m === 0 ? h + "時間" : h + "時間" + m + "分";
}


// ----- 時刻の表示形式・お知らせ -----
// タイムスタンプ → "HH:MM:SS"（padStart(2, "0")：2桁になるよう先頭に0を足す）
function formatTime(timestamp) {
    const d = new Date(timestamp);
    return String(d.getHours()).padStart(2, "0") + ":" +
        String(d.getMinutes()).padStart(2, "0") + ":" +
        String(d.getSeconds()).padStart(2, "0");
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
    // 3秒かけて、屋久島全体が見える位置へ飛ぶ
    // paddingBottomRight：下のコントローラー（画面の1/3）に島が隠れないよう、下側に余白をとる
    map.flyToBounds(YAKUSHIMA_BOUNDS, { duration: 3, paddingBottomRight: [0, window.innerHeight / 3] });
    map.once("moveend", function () {
        // 到着したら、屋久島の外へは動かせない（maxBounds）＆
        // 今の「屋久島全体が入る大きさ」より引いて見られない（minZoom）ようにする → 種子島は見えない
        // getBounds()：今画面に見えている範囲。これをそのまま「動ける範囲」にする
        map.setMaxBounds(map.getBounds());
        map.setMinZoom(map.getZoom());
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
// 前のバージョンで保存した形式のコース（moves が無い）は使わない
if (course.length > 0 && course[0].moves === undefined) course = [];
render();
if (points.length > 0) {
    showToast(`localStorageから ${points.length} 件の目的地を復元しました`);
}
