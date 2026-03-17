// ========== التحقق من تسجيل الدخول ==========
var userStr = sessionStorage.getItem("user");
if (!userStr) {
    window.location.href = "index.html";
}
var user = JSON.parse(userStr);

document.getElementById("displayName").innerText = user.name;
document.getElementById("displayAge").innerText = user.age;

// ========== إعدادات Firebase ==========
var firebaseConfig = {
    apiKey: "AIzaSyAihDkvyBa8XaDJRNvuPHo2n-_sY3KsR-k",
    authDomain: "testy-87676.firebaseapp.com",
    databaseURL: "https://testy-87676-default-rtdb.firebaseio.com",
    projectId: "testy-87676",
    storageBucket: "testy-87676.firebasestorage.app",
    messagingSenderId: "281875165600",
    appId: "1:281875165600:web:41263c687d86e8d7e074c5"
};
firebase.initializeApp(firebaseConfig);
var db = firebase.database();
var onlineRef = db.ref("online-users");

// ========== إعدادات PeerJS مع خوادم STUN إضافية ==========
var peer = new Peer({
    config: {
        'iceServers': [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun2.l.google.com:19302' },
            { urls: 'stun:stun3.l.google.com:19302' },
            { urls: 'stun:stun4.l.google.com:19302' }
        ]
    }
});

// ========== عناصر الصفحة ==========
var remoteVideo = document.getElementById("remote");
var localVideo = document.getElementById("local");
var myIdSpan = document.getElementById("myId");
var onlineListDiv = document.getElementById("onlineList");
var chatInput = document.getElementById("chatInput");
var sendBtn = document.getElementById("sendBtn");
var messagesDiv = document.getElementById("messages");
var muteBtn = document.getElementById("muteBtn");
var flipBtn = document.getElementById("flip");
var resolutionSelect = document.getElementById("resolution");
var endCallBtn = document.getElementById("endCallBtn");
var logoutBtn = document.getElementById("logout");
var logoutDialog = document.getElementById("logoutDialog");
var confirmLogoutBtn = document.getElementById("confirmLogout");
var cancelLogoutBtn = document.getElementById("cancelLogout");
var suspendedDialog = document.getElementById("suspendedDialog");
var suspendedOkBtn = document.getElementById("suspendedOkBtn");
var emojiBtn = document.getElementById("emojiBtn");
var emojiPicker = document.getElementById("emojiPicker");
var emojis = document.querySelectorAll(".emoji");

// ========== متغيرات عامة ==========
var localStream = null;
var currentCall = null;
var currentConnection = null;
var currentCallPeerId = null;
var useFrontCamera = true;
var isMuted = false;
var myPeerId = null;
var heartbeatInterval = null;

// دقة الفيديو الافتراضية (480p)
var currentResolution = {
    width: { ideal: 854 },
    height: { ideal: 480 }
};

if (endCallBtn) endCallBtn.classList.add("hidden");
// ========== نظام تبديل الوضع الداكن/الفاتح ==========
var themeToggle = document.getElementById("themeToggle");
var currentTheme = localStorage.getItem("theme") || "dark";

function setTheme(theme) {
    if (theme === "light") {
        document.body.classList.add("light-mode");
        if (themeToggle) themeToggle.innerText = "☀️";
    } else {
        document.body.classList.remove("light-mode");
        if (themeToggle) themeToggle.innerText = "🌙";
    }
    localStorage.setItem("theme", theme);
}

if (themeToggle) {
    themeToggle.addEventListener("click", function() {
        var newTheme = document.body.classList.contains("light-mode") ? "dark" : "light";
        setTheme(newTheme);
    });
}

// تطبيق الموضوع المحفوظ
setTheme(currentTheme);

// ========== دوال مساعدة للدقة ==========
function getResolutionConstraints(resValue) {
    switch (resValue) {
        case "144":
            return { width: { ideal: 256 }, height: { ideal: 144 } };
        case "240":
            return { width: { ideal: 426 }, height: { ideal: 240 } };
        case "360":
            return { width: { ideal: 640 }, height: { ideal: 360 } };
        case "480":
            return { width: { ideal: 854 }, height: { ideal: 480 } };
        case "720":
            return { width: { ideal: 1280 }, height: { ideal: 720 } };
        case "1080":
            return { width: { ideal: 1920 }, height: { ideal: 1080 } };
        default:
            return { width: { ideal: 854 }, height: { ideal: 480 } };
    }
}

// ========== تشغيل الكاميرا مع إمكانية تغيير الدقة ==========
async function initCamera() {
    try {
        // إيقاف أي تيار سابق
        if (localStream) {
            localStream.getTracks().forEach(t => t.stop());
        }

        var constraints = {
            video: {
                facingMode: useFrontCamera ? "user" : "environment",
                width: currentResolution.width,
                height: currentResolution.height
            },
            audio: true
        };

        localStream = await navigator.mediaDevices.getUserMedia(constraints);
        localVideo.srcObject = localStream;
        localVideo.muted = true; // منع صدى الصوت
        localVideo.style.transform = useFrontCamera ? "scaleX(-1)" : "scaleX(1)";

        // تطبيق حالة كتم الصوت
        var audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) audioTrack.enabled = !isMuted;

        console.log("✅ الكاميرا تعمل بالدقة:", resolutionSelect.value);
    } catch (err) {
        console.error("❌ خطأ في الكاميرا:", err);
        alert("خطأ في تشغيل الكاميرا: " + err.message);
    }
}

// بدء تشغيل الكاميرا
initCamera();

// ========== تغيير الدقة ==========
resolutionSelect.addEventListener("change", function(e) {
    currentResolution = getResolutionConstraints(e.target.value);
    initCamera().then(() => {
        // بعد تغيير الدقة، إذا كانت هناك مكالمة نشطة، نحدث المسار
        if (currentCall && currentCall.peerConnection && localStream) {
            var videoTrack = localStream.getVideoTracks()[0];
            var sender = currentCall.peerConnection.getSenders().find(s => s.track && s.track.kind === "video");
            if (sender && videoTrack) {
                sender.replaceTrack(videoTrack);
                console.log("✅ تم تحديث دقة الفيديو في المكالمة");
            }
        }
    });
});

// ========== قلب الكاميرا ==========
flipBtn.addEventListener("click", function() {
    useFrontCamera = !useFrontCamera;
    initCamera().then(() => {
        // تحديث مسار الفيديو في المكالمة النشطة
        if (currentCall && currentCall.peerConnection && localStream) {
            var videoTrack = localStream.getVideoTracks()[0];
            var sender = currentCall.peerConnection.getSenders().find(s => s.track && s.track.kind === "video");
            if (sender && videoTrack) {
                sender.replaceTrack(videoTrack);
                console.log("✅ تم تحديث الكاميرا في المكالمة");
            }
        }
    });
});

// ========== أحداث PeerJS ==========
peer.on("open", function(id) {
    myPeerId = id;
    myIdSpan.innerText = id;
    console.log("✅ معرفك:", id);

    // تسجيل المستخدم في Firebase مع خاصية الإزالة التلقائية
    var userStatusRef = onlineRef.child(myPeerId);
    userStatusRef.set({
        name: user.name,
        age: user.age,
        lastSeen: firebase.database.ServerValue.TIMESTAMP
    });

    // إزالة المستخدم عند قطع الاتصال
    userStatusRef.onDisconnect().remove();

    // تحديث آخر ظهور كل 10 ثوانٍ
    heartbeatInterval = setInterval(function() {
        userStatusRef.update({ lastSeen: firebase.database.ServerValue.TIMESTAMP });
    }, 10000);
});

peer.on("error", function(err) {
    console.error("❌ خطأ PeerJS:", err);
    alert("خطأ في الاتصال: " + err.type);
});

// استقبال المكالمات
peer.on("call", function(call) {
    console.log("📞 مكالمة واردة من:", call.peer);

    if (!localStream) {
        alert("الكاميرا لم تبدأ بعد");
        return;
    }

    // إذا كانت هناك مكالمة حالية، نغلقها أولاً
    if (currentCall) {
        currentCall.close();
        if (currentConnection) currentConnection.close();
    }

    call.answer(localStream);

    call.on("stream", function(remoteStream) {
        console.log("✅ تم استقبال بث الفيديو");
        remoteVideo.srcObject = remoteStream;
        remoteVideo.play().catch(e => console.error(e));
    });

    call.on("close", function() {
        console.log("🔚 انتهت المكالمة");
        remoteVideo.srcObject = null;
        if (endCallBtn) endCallBtn.classList.add("hidden");
        currentCall = null;
        currentCallPeerId = null;
    });

    currentCall = call;
    currentCallPeerId = call.peer;
    if (endCallBtn) endCallBtn.classList.remove("hidden");

    // إنشاء اتصال دردشة منفصل
    var conn = peer.connect(call.peer);
    conn.on("open", function() {
        console.log("💬 اتصال دردشة مفتوح مع:", call.peer);
        currentConnection = conn;
    });
    conn.on("data", function(data) {
        displayMessage(data, "other");
    });
});

// استقبال اتصالات الدردشة المنفصلة
peer.on("connection", function(conn) {
    console.log("💬 اتصال دردشة واردة من:", conn.peer);
    conn.on("data", function(data) {
        displayMessage(data, "other");
    });
    currentConnection = conn;
});

// ========== استماع لتغييرات المتصلين ==========
onlineRef.on("value", function(snapshot) {
    var users = snapshot.val();
    onlineListDiv.innerHTML = "";

    if (!users) {
        onlineListDiv.innerHTML = "<span class='online-list-placeholder'>لا يوجد متصلون</span>";
        return;
    }

    var now = Date.now();
    var count = 0;

    for (var key in users) {
        if (key === myPeerId) continue;

        var u = users[key];
        // إظهار المستخدمين الذين تم تحديثهم خلال الـ 30 ثانية الماضية
        if (u.lastSeen && (now - u.lastSeen < 30000)) {
            count++;
            var btn = document.createElement("button");
            btn.className = "user-btn";
            if (key === currentCallPeerId) btn.classList.add("active");
            btn.textContent = u.name + " (" + (u.age || "?") + ")";
            btn.onclick = (function(pid) {
                return function() { toggleCall(pid); };
            })(key);
            onlineListDiv.appendChild(btn);
        }
    }

    if (count === 0) {
        onlineListDiv.innerHTML = "<span class='online-list-placeholder'>لا يوجد متصلون آخرون</span>";
    }
});

// ========== دالة الاتصال وإنهاء المكالمة ==========
function toggleCall(peerId) {
    if (!localStream) {
        alert("الكاميرا لم تبدأ بعد");
        return;
    }

    if (currentCall && currentCallPeerId === peerId) {
        // إنهاء المكالمة
        console.log("🔚 إنهاء المكالمة مع:", peerId);
        currentCall.close();
        if (currentConnection) currentConnection.close();
        currentCall = null;
        currentConnection = null;
        currentCallPeerId = null;
        remoteVideo.srcObject = null;
        if (endCallBtn) endCallBtn.classList.add("hidden");
        updateOnlineList();
    } else {
        // بدء مكالمة جديدة
        console.log("📞 بدء مكالمة مع:", peerId);
        if (currentCall) currentCall.close();
        if (currentConnection) currentConnection.close();

        currentCall = peer.call(peerId, localStream);
        currentCallPeerId = peerId;

        currentCall.on("stream", function(remoteStream) {
            console.log("✅ تم استقبال بث الفيديو من:", peerId);
            remoteVideo.srcObject = remoteStream;
            remoteVideo.play().catch(e => console.error(e));
        });

        currentCall.on("close", function() {
            console.log("🔚 انتهت المكالمة مع:", peerId);
            remoteVideo.srcObject = null;
            currentCall = null;
            currentConnection = null;
            currentCallPeerId = null;
            if (endCallBtn) endCallBtn.classList.add("hidden");
        });

        currentCall.on("error", function(err) {
            console.error("❌ خطأ في المكالمة:", err);
            alert("فشل الاتصال");
            currentCall = null;
            currentCallPeerId = null;
        });

        // إنشاء اتصال دردشة
        currentConnection = peer.connect(peerId);
        currentConnection.on("open", function() {
            console.log("💬 اتصال دردشة مفتوح مع:", peerId);
        });
        currentConnection.on("data", function(data) {
            displayMessage(data, "other");
        });

        if (endCallBtn) endCallBtn.classList.remove("hidden");
    }
}

function updateOnlineList() {
    onlineRef.once("value");
}

// ========== الدردشة ==========
function displayMessage(text, sender) {
    var msg = document.createElement("div");
    msg.className = "message" + (sender === "me" ? " me" : "");
    msg.innerText = (sender === "me" ? "أنا: " : "صديق: ") + text;
    messagesDiv.appendChild(msg);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

sendBtn.addEventListener("click", function() {
    var text = chatInput.value.trim();
    if (text === "") return;

    displayMessage(text, "me");

    if (currentConnection && currentConnection.open) {
        currentConnection.send(text);
        console.log("📤 تم إرسال الرسالة:", text);
    } else {
        alert("لا يوجد اتصال دردشة نشط");
    }

    chatInput.value = "";
});

chatInput.addEventListener("keypress", function(e) {
    if (e.key === "Enter") sendBtn.click();
});

// ========== كتم الصوت ==========
muteBtn.addEventListener("click", function() {
    if (!localStream) return;
    var audioTrack = localStream.getAudioTracks()[0];
    if (audioTrack) {
        isMuted = !isMuted;
        audioTrack.enabled = !isMuted;
        muteBtn.innerText = isMuted ? "🔇" : "🔊";
        muteBtn.classList.toggle("muted", isMuted);
        console.log("🔊 حالة كتم الصوت:", isMuted ? "مكتوم" : "فعال");
    }
});

// ========== زر إنهاء المكالمة ==========
if (endCallBtn) {
    endCallBtn.addEventListener("click", function() {
        if (currentCall) {
            currentCall.close();
            if (currentConnection) currentConnection.close();
            currentCall = null;
            currentConnection = null;
            currentCallPeerId = null;
            remoteVideo.srcObject = null;
            endCallBtn.classList.add("hidden");
        }
    });
}

// ========== الإيموجي ==========
emojiBtn.addEventListener("click", function() {
    emojiPicker.classList.toggle("hidden");
});
emojis.forEach(function(emo) {
    emo.addEventListener("click", function() {
        chatInput.value += emo.innerText;
        emojiPicker.classList.add("hidden");
        chatInput.focus();
    });
});

// ========== تسجيل الخروج ==========
logoutBtn.addEventListener("click", function() {
    logoutDialog.classList.remove("hidden");
});

confirmLogoutBtn.addEventListener("click", function() {
    if (myPeerId) onlineRef.child(myPeerId).remove();
    if (heartbeatInterval) clearInterval(heartbeatInterval);
    if (localStream) localStream.getTracks().forEach(t => t.stop());
    if (peer) peer.destroy();
    sessionStorage.removeItem("user");
    window.location.href = "index.html";
});

cancelLogoutBtn.addEventListener("click", function() {
    logoutDialog.classList.add("hidden");
});

logoutDialog.addEventListener("click", function(e) {
    if (e.target === logoutDialog) logoutDialog.classList.add("hidden");
});
suspendedDialog.addEventListener("click", function(e) {
    if (e.target === suspendedDialog) suspendedDialog.classList.add("hidden");
});

if (suspendedOkBtn) {
    suspendedOkBtn.addEventListener("click", function() {
        suspendedDialog.classList.add("hidden");
        window.location.href = "index.html";
    });
}