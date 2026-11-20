// ======================================================================
//  Travel Route Simulator - script_memo.js
//
//  ★プレゼン用の目印★
//  「【localStorage】」と書いてある箇所が、データ保存・読み込みの処理です。
//
//  ※今回は jQuery を使わず、素のJavaScript（Vanilla JS）で書いています。
//    jQuery との対応表：
//      $("#map")                    ≒ document.getElementById("map")
//      $("#btn").on("click", ...)   ≒ document.getElementById("btn").addEventListener("click", ...)
//      $("#list").append(要素)      ≒ list.appendChild(要素)
//      $("#list").empty()           ≒ list.innerHTML = ""
// ======================================================================


// ----------------------------------------------------------------------
// 1. 定数（書き換えない値）
// ----------------------------------------------------------------------

// localStorageに保存するときの「キー（名前）」
const STORAGE_KEY = "travelPoints";

// 地図の初期位置（渋谷区の中心あたり）[緯度, 経度]
// 【配列】[ ] で囲むと、複数の値を1つの箱にまとめられる。[0]番目が緯度、[1]番目が経度
const SHIBUYA_CENTER = [35.6640, 139.6982];
const DEFAULT_ZOOM = 14;

// 渋谷区をすっぽり囲む四角形の範囲 [[南西の角], [北東の角]]
// この範囲の外には地図を動かせない＆ピンを立てられないようにする
const SHIBUYA_BOUNDS = [
    [35.6390, 139.6600],  // 南西（笹塚・代官山の南側あたり）
    [35.6930, 139.7230]   // 北東（千駄ヶ谷・新宿駅南口あたり）
];


// ----------------------------------------------------------------------
// 2. 状態（アプリが今持っているデータ）
// ----------------------------------------------------------------------

// 【なぜ配列で管理するの？】
//   メモ帳アプリでは「タイトル」と「本文」を1つずつ保存していたが、
//   今回は「地点」がいくつも増えていく。
//   そこで、地点のデータを配列（リスト）にまとめて持っておき、
//   「配列が変わったら → 保存する → 画面を描き直す」というルールで動かす。
//   こうすると、画面とデータがズレない＆リロード後の復元もカンタンになる！
//
// 中身のイメージ：
//   [
//     { id: 1700000000000, lat: 35.68, lng: 139.76, timestamp: 1700000000000, name: "Point 1" },
//     { id: 1700000005000, lat: 35.69, lng: 139.70, timestamp: 1700000005000, name: "Point 2" }
//   ]
//   { } で囲んだものは【オブジェクト】。「名前: 値」のセットで、1つの地点の情報をまとめている。
let points = [];

let markers = [];       // 地図上のピン（Leafletのマーカー）を入れておく配列
let routeLine = null;   // 地点同士を結ぶ線。null は「まだ何も入っていない」という意味

let lastAddedId = null; // 追加したばかりの地点のID（その地点のカードだけアニメーションさせる）
let activeIndex = null; // タイムラインで選択中のカードの番号

// localStorageが使える環境かどうか（使えない時はメモリ上だけで動かす）
let storageAvailable = true;


// ----------------------------------------------------------------------
// 3. HTMLの要素を取得（jQueryの $("#id") にあたる）
// ----------------------------------------------------------------------
const timelineEl = document.getElementById("timeline");
const emptyStateEl = document.getElementById("empty-state");
const pointCountEl = document.getElementById("point-count");
const totalDistanceEl = document.getElementById("total-distance");
const lastSavedEl = document.getElementById("last-saved");
const networkBadgeEl = document.getElementById("network-badge");
const networkTextEl = document.getElementById("network-text");
const syncBtn = document.getElementById("sync-btn");
const resetBtn = document.getElementById("reset-btn");
const toastEl = document.getElementById("toast");


// ----------------------------------------------------------------------
// 4. 地図の初期化（Leaflet.js）
// ----------------------------------------------------------------------

// 【L とは？】
//   Leaflet.js を読み込むと使えるようになる「命令のまとめ役」。
//   jQueryでいう $ のようなもの。L.map() で地図を作る、L.marker() でピンを立てる…と使う。

// L.map("map") … id="map" の div に地図を作る
// .setView(位置, ズーム) … 最初に表示する場所と拡大率
//
// 【maxBounds】地図をドラッグしても、この範囲の外には出られなくする設定
// 【maxBoundsViscosity: 1.0】範囲の端で「ピタッ」と止める強さ（0〜1。1だと一切はみ出さない）
const map = L.map("map", {
    zoomControl: false,
    maxBounds: SHIBUYA_BOUNDS,
    maxBoundsViscosity: 1.0
}).setView(SHIBUYA_CENTER, DEFAULT_ZOOM);

// 【getBoundsZoom】「渋谷区の範囲がちょうど画面に収まるズーム」を計算してくれる
// それを最小ズーム（これ以上は引いて見られない）にすることで、東京全体や日本全体まで縮小できなくする
map.setMinZoom(map.getBoundsZoom(SHIBUYA_BOUNDS));
map.fitBounds(SHIBUYA_BOUNDS);

// ズームボタン（＋−）を右下に配置
L.control.zoom({ position: "bottomright" }).addTo(map);

// 【タイル（tile）とは？】
//   地図画像は1枚の巨大な画像ではなく、小さな正方形の画像（タイル）を敷き詰めて表示している。
//   {z}=ズーム、{x}{y}=位置 を自動で当てはめて、必要な分だけ画像を取ってくる。
//   OpenStreetMap はAPIキー不要で使える無料の地図。attribution は「著作権表示」で、表示が必須。
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors"
}).addTo(map);


// ======================================================================
// 5. 【localStorage】保存・読み込み・削除の処理
// ======================================================================

// 【localStorage】配列 points を保存する関数
function saveToStorage() {
    // localStorage が使えない環境なら、何もしない（メモリ上だけで動く）
    if (storageAvailable === false) {
        return;
    }

    // 【try / catch とは？】
    //   try { } の中でエラーが起きても、アプリ全体が止まらないように
    //   catch { } で受け止めて、代わりの処理をする仕組み。
    //   なぜ必要？ → シークレットモードや容量オーバーで localStorage が使えないと、
    //   エラーで JavaScript 全体が止まってしまうから。
    try {
        // 【JSON.stringify とは？】
        //   localStorage は「文字列」しか保存できない。
        //   なので、配列やオブジェクトを JSON という形式の「文字列」に変換してから保存する。
        //   例：[{name:"Point 1"}] → '[{"name":"Point 1"}]'
        const jsonText = JSON.stringify(points);

        // ★ ここで実際に localStorage に保存！（メモ帳アプリと同じ setItem）
        localStorage.setItem(STORAGE_KEY, jsonText);

        // 保存できた時刻を画面の「Last saved」に表示（保存されていることが目で見てわかる）
        lastSavedEl.textContent = formatTime(Date.now());

        console.log("【localStorage】保存しました:", points);
    } catch (error) {
        storageAvailable = false;
        console.warn("【localStorage】保存できませんでした:", error);
        showToast("保存できない環境です（メモリのみで動作中）");
    }
}


// 【localStorage】保存されている配列を読み込む関数
function loadFromStorage() {
    try {
        // ★ localStorage から文字列を取り出す（メモ帳アプリと同じ getItem）
        const jsonText = localStorage.getItem(STORAGE_KEY);

        // まだ1度も保存していなければ null が返ってくる → 空の配列を返す
        if (jsonText === null) {
            return [];
        }

        // 【JSON.parse とは？】
        //   JSON.stringify の逆。保存しておいた「文字列」を、元の配列・オブジェクトに戻す。
        const data = JSON.parse(jsonText);

        // 【Array.isArray】中身が本当に配列かチェック（壊れたデータ対策）
        if (Array.isArray(data)) {
            console.log("【localStorage】読み込みました:", data);
            return data;
        }
        return [];
    } catch (error) {
        // localStorage が使えない or 中身が壊れていた場合
        console.warn("【localStorage】読み込めませんでした:", error);
        return [];
    }
}


// 【localStorage】保存データを削除する関数
function clearStorage() {
    try {
        // ★ キーを指定して削除（メモ帳アプリと同じ removeItem）
        localStorage.removeItem(STORAGE_KEY);
        console.log("【localStorage】削除しました");
    } catch (error) {
        console.warn("【localStorage】削除できませんでした:", error);
    }
}


// localStorage が使える環境かを最初にチェックする関数
function checkStorage() {
    try {
        // 試しに書いて消してみる。失敗したら catch に飛ぶ
        localStorage.setItem("__test__", "1");
        localStorage.removeItem("__test__");
        return true;
    } catch (error) {
        return false;
    }
}


// ======================================================================
// 6. 地点を追加する
// ======================================================================
function addPoint(lat, lng) {
    // 【Date.now()】1970年1月1日からの経過ミリ秒（例：1763600000000）
    //   毎回ちがう数字になるので、ID（地点ごとの背番号）として使える
    const now = Date.now();

    const newPoint = {
        id: now,
        lat: lat,
        lng: lng,
        timestamp: now,
        name: "Point " + (points.length + 1)   // 1件目なら "Point 1"
    };

    // 【push】配列の最後にデータを追加する
    points.push(newPoint);

    // 【localStorage】状態が変わったら、すぐに保存！
    saveToStorage();

    // 画面を描き直す（この時点では、前の地点とは「直線（点線）」で結ばれる）
    lastAddedId = newPoint.id;
    renderAll();
    lastAddedId = null;

    // 一番下に追加されたカードが見えるようにスクロール
    const lastCard = timelineEl.lastElementChild;
    if (lastCard) {
        // scrollIntoView：その要素が見える位置までスクロールしてくれる命令
        lastCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    // 道路に沿った徒歩ルートを取りに行く（取れたら直線から道路沿いの線に描き変わる）
    updateRoutes();
}


// ======================================================================
// 6.5 道路に沿った「徒歩ルート」を取得する（ルート検索API）
// ======================================================================

// 【API（エーピーアイ）とは？】
//   他のサービスの機能を、URLにアクセスするだけで使わせてもらう仕組み。
//   ここでは「OSRM（オーエスアールエム）」という無料のルート検索サービスを使う。
//   「A地点からB地点まで、歩いて行く最短ルートを教えて」とURLで聞くと、
//   道路に沿った座標のリスト・距離・所要時間を返してくれる。APIキーは不要。
//   ※地図と同じ OpenStreetMap の道路データを使っている、ドイツの団体が運営する公開サーバー
//
// なぜ必要？ → 地点と地点を直線で結ぶと、建物や線路を突き抜けてしまう。
//   実際に歩ける道を通る線にするには、道路の情報を持っているサービスに計算してもらう必要がある。
const ROUTING_URL = "https://routing.openstreetmap.de/routed-foot/route/v1/foot/";

// 2地点間の徒歩ルートを取得する関数
// 【async / await とは？】
//   インターネットへの問い合わせは、返事が来るまで時間がかかる（0.5秒〜数秒）。
//   async を付けた関数の中では、await を付けると「返事が来るまでここで待つ」ことができる。
//   なぜ必要？ → 返事を待たずに次へ進むと、まだ届いていないデータを使おうとしてエラーになるため。
//   しかも待っている間も画面は固まらない（地図の操作などは普通にできる）。
async function fetchRoute(from, to) {
    // OSRM は「経度,緯度」の順番で書くルール（Leafletは「緯度,経度」なので逆になる点に注意！）
    const url = `${ROUTING_URL}${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;

    try {
        // 【fetch】指定したURLにアクセスして、返事（レスポンス）を受け取る命令
        const response = await fetch(url);

        // 【response.ok】アクセスが成功したか（true / false）
        if (response.ok === false) {
            return null;
        }

        // 返事の中身（JSON形式の文字列）を、JavaScriptのオブジェクトに変換する
        const data = await response.json();

        // ルートが見つからなかった場合
        if (data.code !== "Ok" || data.routes.length === 0) {
            return null;
        }

        const route = data.routes[0];

        // 返ってくる座標は [経度, 緯度] なので、Leaflet用の [緯度, 経度] に並べ替える
        const path = route.geometry.coordinates.map((coord) => [coord[1], coord[0]]);

        return {
            path: path,                 // 道路に沿った座標のリスト
            distance: route.distance,   // 距離（メートル）
            duration: route.duration    // 所要時間（秒）
        };
    } catch (error) {
        // オフライン・サーバーが落ちている等で失敗した場合
        console.warn("ルートを取得できませんでした:", error);
        return null;
    }
}


// まだ道路ルートを持っていない区間を探して、順番に取得していく関数
// （地点追加時・ページ読み込み時・オンライン復帰時に呼ばれる）
let isRouting = false;      // 今ルートを取得中かどうか（同時に何回も動かないようにするため）
let needsRetry = false;     // 取得中に新しい地点が追加されたかどうか

async function updateRoutes() {
    // すでに取得中なら「終わったらもう1回やって」と印を付けるだけにする
    if (isRouting) {
        needsRetry = true;
        return;
    }

    // オフラインなら問い合わせない（直線のまま。オンラインに戻ったら再実行される）
    if (navigator.onLine === false) {
        return;
    }

    isRouting = true;

    // i = 1 から始めるのは、「1つ前の地点 → この地点」の区間を見るため
    for (let i = 1; i < points.length; i++) {
        const target = points[i];

        // すでにルートを持っている区間はスキップ（【continue】ループの次の周に進む）
        if (target.route) {
            continue;
        }

        const result = await fetchRoute(points[i - 1], target);

        // 待っている間にResetされていたら、そこで終了（【break】ループを抜ける）
        if (points[i] !== target) {
            break;
        }

        if (result !== null) {
            // ルートの情報を地点のデータに追加する
            target.route = result.path;
            target.routeDistance = result.distance;
            target.routeDuration = result.duration;

            // 【localStorage】ルートも一緒に保存！
            //   → 一度取得したルートは、オフラインでも再読み込み後でも道路沿いの線で表示できる
            saveToStorage();

            renderRoute();
            renderTimeline();
            renderStats();
        }
    }

    isRouting = false;

    // 取得中に新しい地点が増えていたら、もう一度実行
    if (needsRetry) {
        needsRetry = false;
        updateRoutes();
    }
}


// ======================================================================
// 7. 画面を全部描き直す（配列 points をもとに、地図とタイムラインを作る）
//    追加の時も、リロード後の復元の時も、この関数を呼ぶだけでOK！
// ======================================================================
function renderAll() {
    renderMarkers();
    renderRoute();
    renderTimeline();
    renderStats();
}


// ----- 7-1. ピン（マーカー）を描く -----
function renderMarkers() {
    // いったん古いピンを全部消す
    // 【forEach】配列の中身を1つずつ取り出して、同じ処理をくり返す（for文の簡単版）
    // 【アロー関数】 (marker) => { ... } は function(marker) { ... } の短い書き方
    markers.forEach((marker) => {
        map.removeLayer(marker);
    });
    markers = [];

    // 配列 points の数だけピンを立てる（index は 0, 1, 2... の番号）
    points.forEach((point, index) => {
        // 【L.divIcon】画像の代わりに、自分で書いたHTML＋CSSをピンとして使える
        //   → アプリのデザインに合わせた、番号入りの丸いピンにするため
        //   最後の地点（＝今いる場所）だけ is-latest クラスを付けて、色を変える
        //   【三項演算子】 条件 ? Aの値 : Bの値 … 条件が true なら A、false なら B（if文の短い書き方）
        const isLatest = index === points.length - 1;
        const pinClass = isLatest ? "pin is-latest" : "pin";

        const icon = L.divIcon({
            className: "",                         // Leafletのデフォルトの白い四角を消す
            html: `<div class="${pinClass}">${index + 1}</div>`,
            iconSize: [26, 26],
            iconAnchor: [13, 13],                  // 丸の中心を地点に合わせる
            popupAnchor: [0, -14]
        });

        const marker = L.marker([point.lat, point.lng], { icon: icon })
            .addTo(map)
            .bindPopup(`<strong>${point.name}</strong><br>${formatTime(point.timestamp)}`);

        markers.push(marker);
    });
}


// ----- 7-2. ルート（線）を描く -----
function renderRoute() {
    // 古い線があれば消す
    if (routeLine !== null) {
        map.removeLayer(routeLine);
        routeLine = null;
    }

    // 2地点以上ないと線は引けない
    if (points.length < 2) {
        return;
    }

    // 【L.layerGroup】複数の線をひとまとめにする「入れ物」
    //   区間ごとに「道路沿いの実線」と「直線の点線」を描き分けるので、線が何本にもなる。
    //   入れ物にまとめておけば、消す時に map.removeLayer(routeLine) の1回で全部消せる。
    routeLine = L.layerGroup().addTo(map);

    for (let i = 1; i < points.length; i++) {
        const prev = points[i - 1];
        const curr = points[i];

        if (curr.route) {
            // 道路ルートを取得済み → 道に沿った「実線」
            // 【L.polyline】複数の座標を順番に結ぶ線
            L.polyline(curr.route, {
                color: "#e11d48",   // アクセントカラー（CSSの --accent と同じ色）
                weight: 5,          // 線の太さ
                opacity: 0.85,
                lineCap: "round",
                lineJoin: "round"
            }).addTo(routeLine);
        } else {
            // まだ取得できていない（取得中 or オフライン）→ 2点を直接結ぶ「点線」
            L.polyline([[prev.lat, prev.lng], [curr.lat, curr.lng]], {
                color: "#9ca3af",
                weight: 3,
                dashArray: "6 8",   // 点線（6px描いて8px空ける）
                lineCap: "round"
            }).addTo(routeLine);
        }
    }
}


// ----- 7-3. タイムラインのカードを描く -----
function renderTimeline() {
    // 中身を空にする（jQueryの .empty() と同じ）
    timelineEl.innerHTML = "";

    // データが0件なら案内を表示、1件以上なら隠す
    // 【classList.toggle(クラス名, 条件)】条件が true ならクラスを付け、false なら外す
    emptyStateEl.classList.toggle("hidden", points.length > 0);

    points.forEach((point, index) => {
        // 【createElement】HTMLの要素（ここでは li）をJSで新しく作る
        const li = document.createElement("li");
        li.className = "card";

        // 1つ前の地点からの移動情報（1件目は出発地点なので表示しない）
        let routeInfo = "";
        if (index > 0) {
            if (point.route) {
                // 【Math.round】四捨五入。秒 → 分 に直して表示
                const km = (point.routeDistance / 1000).toFixed(2);
                const minutes = Math.max(1, Math.round(point.routeDuration / 60));
                routeInfo = `<p class="card-route">前の地点から 徒歩 ${minutes}分 ・ ${km} km</p>`;
            } else {
                routeInfo = `<p class="card-route is-pending">ルート未取得（直線で表示中）</p>`;
            }
        }

        // 【toFixed(4)】小数点以下4桁にそろえる（35.681236 → "35.6812"）
        li.innerHTML = `
            <span class="card-index">${index + 1}</span>
            <div class="card-body">
                <div class="card-row">
                    <p class="card-title">${point.name}</p>
                    <time class="card-time">${formatTime(point.timestamp)}</time>
                </div>
                <p class="card-coords">${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}</p>
                ${routeInfo}
            </div>
        `;

        // 追加したばかりのカードだけ、ふわっと出るアニメーションを付ける
        // （ルート取得後の描き直しで、全部のカードがチカチカしないように）
        if (point.id === lastAddedId) {
            li.classList.add("is-new");
        }

        // 選択中だったカードは、描き直した後も選択状態のままにする
        if (index === activeIndex) {
            li.classList.add("is-active");
        }

        // カードをクリックしたら、その場所へ地図が飛んでいく（プレゼン用演出）
        li.addEventListener("click", () => {
            focusPoint(index, li);
        });

        // 作った li を ul の中に追加（jQueryの .append() と同じ）
        timelineEl.appendChild(li);
    });
}


// ----- 7-4. 統計（地点数・総距離）を更新 -----
function renderStats() {
    // 【textContent】要素の中の文字を書き換える（jQueryの .text() と同じ）
    pointCountEl.textContent = points.length;

    let totalMeters = 0;
    // 1つ前の地点との距離を順番に足していく（i=1 から始めるのがポイント）
    for (let i = 1; i < points.length; i++) {
        const prev = points[i - 1];
        const curr = points[i];

        if (curr.route) {
            // 道路ルートを取得済みなら、実際に歩く距離を使う
            totalMeters += curr.routeDistance;
        } else {
            // 未取得なら直線距離で仮計算
            // 【map.distance】Leafletが2地点間の距離（メートル）を計算してくれる
            totalMeters += map.distance([prev.lat, prev.lng], [curr.lat, curr.lng]);
        }
    }

    // メートル → キロメートル にして、小数点1桁で表示
    totalDistanceEl.textContent = (totalMeters / 1000).toFixed(1);
}


// ======================================================================
// 8. カードクリック → 地図がスムーズに移動（map.flyTo）
// ======================================================================
function focusPoint(index, cardEl) {
    const point = points[index];

    // 【flyTo】指定した場所へ、飛行機のようになめらかにズーム移動するアニメーション
    map.flyTo([point.lat, point.lng], 16, { duration: 1.5 });

    // 移動が終わったら(moveend)、ピンの吹き出しを開く
    // 【once】イベントを「1回だけ」受け取る（何度も開かないように）
    map.once("moveend", () => {
        markers[index].openPopup();
    });

    // 選択中のカードに枠線を付ける（他のカードからは外す）
    // 【querySelectorAll】CSSと同じ書き方（.card）で、当てはまる要素を全部取ってくる
    document.querySelectorAll(".card").forEach((card) => {
        card.classList.remove("is-active");
    });
    cardEl.classList.add("is-active");
    activeIndex = index;
}


// ======================================================================
// 9. 日時を「HH:MM:SS」の形にする
// ======================================================================
function formatTime(timestamp) {
    // 【new Date(数値)】ミリ秒の数値から「日付と時刻のデータ」を作る
    const date = new Date(timestamp);

    // 【padStart(2, "0")】2桁になるまで先頭に "0" を足す（"5" → "05"）
    //   String() で数値を文字列に変換してから使う
    const hh = String(date.getHours()).padStart(2, "0");
    const mm = String(date.getMinutes()).padStart(2, "0");
    const ss = String(date.getSeconds()).padStart(2, "0");

    return `${hh}:${mm}:${ss}`;
}


// ======================================================================
// 10. トースト通知（画面下にスッと出て、数秒で消えるメッセージ）
// ======================================================================
let toastTimer = null;

function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("is-show");

    // 前のタイマーが残っていたら止める（連続で表示した時に、すぐ消えないように）
    clearTimeout(toastTimer);

    // 【setTimeout(処理, ミリ秒)】指定した時間が経ったあとに処理を1回だけ実行する
    //   3000ミリ秒 = 3秒後にトーストを隠す
    toastTimer = setTimeout(() => {
        toastEl.classList.remove("is-show");
    }, 3000);
}


// ======================================================================
// 11. ネットワーク状態の監視（Online / Offline Cache Mode）
// ======================================================================
function updateNetworkBadge() {
    // 【navigator.onLine】ブラウザが今インターネットにつながっているかを true / false で教えてくれる
    if (navigator.onLine) {
        networkBadgeEl.classList.remove("badge-offline");
        networkBadgeEl.classList.add("badge-online");
        networkTextEl.textContent = "Online";
    } else {
        networkBadgeEl.classList.remove("badge-online");
        networkBadgeEl.classList.add("badge-offline");
        networkTextEl.textContent = "Offline Cache Mode";
    }
}

// 【addEventListener】「〇〇が起きたら、この処理をして」と登録する（jQueryの .on() と同じ）
// window の "online" / "offline" イベントは、ネット接続が切り替わった瞬間に発生する
window.addEventListener("online", () => {
    updateNetworkBadge();
    showToast("オンラインに復帰しました。ルートを更新します");

    // オフラインの間に直線で結んでいた区間を、道路沿いのルートに描き直す
    updateRoutes();
});

window.addEventListener("offline", () => {
    updateNetworkBadge();
    showToast("オフラインです。記録は端末に保存され続けます");
});


// ======================================================================
// 12. イベント登録（クリック操作）
// ======================================================================

// ----- 地図をクリック → 地点を追加 -----
// Leafletの地図は map.on("click", ...) でクリックを受け取れる（jQueryと似た書き方！）
// e には「クリックの情報」が入っていて、e.latlng にクリックした場所の緯度(lat)・経度(lng)がある
map.on("click", (e) => {
    // 【L.latLngBounds(...).contains(地点)】その地点が範囲の中にあれば true を返す
    // 渋谷区の範囲外（画面の端に少し見えている部分）をクリックした時は記録しない
    const inShibuya = L.latLngBounds(SHIBUYA_BOUNDS).contains(e.latlng);
    if (inShibuya === false) {
        showToast("渋谷区の範囲外です");
        return;
    }

    addPoint(e.latlng.lat, e.latlng.lng);
});


// ----- Syncボタン（同期の “シミュレーション”） -----
// ※実際にはサーバーへ送信していません。プレゼン用の「擬似的な」演出です。
syncBtn.addEventListener("click", () => {
    const label = syncBtn.querySelector(".btn-label");

    // ローディング状態にする（スピナー表示＆ボタンを押せなくする）
    syncBtn.classList.add("is-loading");
    syncBtn.disabled = true;
    label.textContent = "Syncing...";

    // 2秒後に「同期完了」とする
    setTimeout(() => {
        syncBtn.classList.remove("is-loading");
        syncBtn.disabled = false;
        label.textContent = "Sync";
        showToast(`データをサーバーに同期しました（${points.length}件）`);
    }, 2000);
});


// ----- Resetボタン（全消去） -----
resetBtn.addEventListener("click", () => {
    // 【confirm】「OK / キャンセル」の確認ダイアログを出す。OKなら true が返ってくる
    const ok = confirm("記録したすべての地点を削除します。よろしいですか？");
    if (ok === false) {
        return; // キャンセルなら何もしない
    }

    // 【localStorage】保存データを削除
    clearStorage();

    // 配列を空にして、画面を描き直す（ピン・線・カードが全部消える）
    points = [];
    activeIndex = null;
    renderAll();
    lastSavedEl.textContent = "--:--:--";

    // 地図を初期位置に戻す
    map.flyToBounds(SHIBUYA_BOUNDS);
    showToast("すべての記録をリセットしました");
});


// ======================================================================
// 13. 初期化（ページを開いた時に1回だけ実行）
// ======================================================================
function init() {
    // localStorage が使えるかチェック
    storageAvailable = checkStorage();

    // 【localStorage】保存されているデータを読み込んで、配列 points に入れる
    if (storageAvailable) {
        points = loadFromStorage();
    }

    // 読み込んだデータで、ピン・線・タイムラインを “復元”
    renderAll();

    // ネットワーク状態のバッジを最初に1回表示
    updateNetworkBadge();

    // ルートが未取得の区間があれば、取りに行く（以前の直線だけのデータもここで道路沿いになる）
    updateRoutes();

    if (storageAvailable === false) {
        showToast("localStorageが使えないため、再読み込みすると記録は消えます");
        return;
    }

    if (points.length > 0) {
        // 最後に保存された時刻＝最後の地点の時刻を表示
        lastSavedEl.textContent = formatTime(points[points.length - 1].timestamp);

        // 【fitBounds】全部のピンが画面に収まるように、地図の位置とズームを自動調整
        const latlngs = points.map((point) => [point.lat, point.lng]);
        map.fitBounds(latlngs, { padding: [60, 60], maxZoom: 16 });

        // 永続化の証明：リロードしてもデータが残っていることをアピール！
        showToast(`localStorageから ${points.length} 件の記録を復元しました`);
    }
}

init();
