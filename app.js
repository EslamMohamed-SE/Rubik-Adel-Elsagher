(() => {
    // ألوان كلاسيكية وقورة ومريحة للعين
    const PALETTE = ['#c93b4b', '#d97b29', '#efeae0', '#deb238', '#228b63', '#2f65b5'];
    const AXES = [
        { axis: 0, sign: 1 }, { axis: 0, sign: -1 },
        { axis: 1, sign: 1 }, { axis: 1, sign: -1 },
        { axis: 2, sign: 1 }, { axis: 2, sign: -1 }
    ];

    let N = 21, H = 10;
    let moves = 0, seconds = 0, ticking = false, timer = null, busy = false;
    let yaw = -0.62, pitch = 0.44, velYaw = 0, velPitch = 0;
    let anim = null;
    let dirty = true;
    let soundEnabled = true;
    let audioCtx = null;
    let historyStack = [];

    let count = 0;
    let px, py, pz, nx, ny, nz, col, px0, py0, pz0, nx0, ny0, nz0;
    let visibleQuads = [];

    function playClickSound() {
        if (!soundEnabled) return;
        try {
            if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(240, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(95, audioCtx.currentTime + 0.045);
            gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.045);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start();
            osc.stop(audioCtx.currentTime + 0.05);
        } catch (_) { }
    }

    function playWinSound() {
        if (!soundEnabled) return;
        try {
            if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            const notes = [523.25, 659.25, 783.99, 1046.5];
            notes.forEach((freq, idx) => {
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.type = 'sine';
                const t = audioCtx.currentTime + idx * 0.11;
                osc.frequency.setValueAtTime(freq, t);
                gain.gain.setValueAtTime(0.09, t);
                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
                osc.connect(gain);
                gain.connect(audioCtx.destination);
                osc.start(t);
                osc.stop(t + 0.3);
            });
        } catch (_) { }
    }

    function saveProgress() {
        try {
            localStorage.setItem('rubik_adel_state', JSON.stringify({
                N, moves, seconds,
                px: Array.from(px), py: Array.from(py), pz: Array.from(pz),
                nx: Array.from(nx), ny: Array.from(ny), nz: Array.from(nz)
            }));
        } catch (_) { }
    }

    function loadProgress() {
        try {
            const raw = localStorage.getItem('rubik_adel_state');
            if (!raw) return false;
            const data = JSON.parse(raw);
            if (!data.N || data.N < 21 || data.N > 30) return false;
            buildCube(data.N);
            document.querySelectorAll('.s-btn').forEach(b => {
                b.classList.toggle('active', parseInt(b.dataset.n, 10) === data.N);
            });
            if (data.px && data.px.length === count) {
                px.set(data.px); py.set(data.py); pz.set(data.pz);
                nx.set(data.nx); ny.set(data.ny); nz.set(data.nz);
            }
            moves = data.moves || 0;
            seconds = data.seconds || 0;
            updateStats();
            return true;
        } catch (_) {
            return false;
        }
    }

    function buildCube(size) {
        N = size;
        H = (N - 1) / 2;
        count = 6 * N * N;
        px = new Float32Array(count); py = new Float32Array(count); pz = new Float32Array(count);
        nx = new Float32Array(count); ny = new Float32Array(count); nz = new Float32Array(count);
        px0 = new Float32Array(count); py0 = new Float32Array(count); pz0 = new Float32Array(count);
        nx0 = new Float32Array(count); ny0 = new Float32Array(count); nz0 = new Float32Array(count);
        col = new Uint8Array(count);

        let idx = 0;
        const push = (c, x, y, z, vx, vy, vz) => {
            px[idx] = px0[idx] = x; py[idx] = py0[idx] = y; pz[idx] = pz0[idx] = z;
            nx[idx] = nx0[idx] = vx; ny[idx] = ny0[idx] = vy; nz[idx] = nz0[idx] = vz;
            col[idx] = c;
            idx++;
        };

        for (let i = 0; i < N; i++) {
            const a = i - H;
            for (let j = 0; j < N; j++) {
                const b = j - H;
                push(0, H, b, a, 1, 0, 0);
                push(1, -H, b, a, -1, 0, 0);
                push(2, a, H, b, 0, 1, 0);
                push(3, a, -H, b, 0, -1, 0);
                push(4, a, b, H, 0, 0, 1);
                push(5, a, b, -H, 0, 0, -1);
            }
        }
        document.getElementById('titleNum').textContent = N;
        document.getElementById('subTitle').textContent = `إهداء خاص تقديراً لمسيرة حافلة · مكعب ${N}×${N}`;
        document.getElementById('badgeSize').textContent = `${N} × ${N}`;
        document.title = `RUBIK ${N} — To The Hero Adel Elsagher`;
        historyStack = [];
        dirty = true;
    }

    document.querySelectorAll('.s-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (busy) return;
            const val = parseInt(btn.dataset.n, 10);
            document.querySelectorAll('.s-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById('winBanner').classList.remove('show');
            anim = null;
            stopTimer(); seconds = 0; moves = 0; updateStats();
            buildCube(val);
            saveProgress();
            say(`تم تجهيز مكعب ${N}×${N} بكل دقة.`, 'جاهز للعب');
        });
    });

    const canvas = document.getElementById('cube'), ctx = canvas.getContext('2d', { alpha: true });
    let W = 0, Ht = 0;
    function resize() {
        const r = canvas.getBoundingClientRect();
        const d = Math.min(window.devicePixelRatio || 1, 1.5);
        W = r.width; Ht = r.height;
        canvas.width = Math.round(W * d);
        canvas.height = Math.round(Ht * d);
        ctx.setTransform(d, 0, 0, d, 0, 0);
        dirty = true;
    }
    new ResizeObserver(resize).observe(canvas);

    // إسقاط متوازي/بعيد شبه متساوي القياس يمنع أي انتفاخ أو شكل "بطاطسايا" ويحافظ على استقامة الخطوط
    function projectPoint(x, y, z, cy, sy, cp, sp, camDist, scale, cx0, cy0) {
        const x1 = x * cy - z * sy;
        const z1 = x * sy + z * cy;
        const y2 = y * cp - z1 * sp;
        const z2 = y * sp + z1 * cp;
        const persp = camDist / (camDist - z2);
        return [cx0 + x1 * scale * persp, cy0 - y2 * scale * persp, z2];
    }

    function getBasisForNormal(vx, vy, vz, ht) {
        if (vx > 0.5) return [0, ht, 0, 0, 0, ht];
        if (vx < -0.5) return [0, 0, ht, 0, ht, 0];
        if (vy > 0.5) return [0, 0, ht, ht, 0, 0];
        if (vy < -0.5) return [ht, 0, 0, 0, 0, ht];
        if (vz > 0.5) return [ht, 0, 0, 0, ht, 0];
        return [0, ht, 0, ht, 0, 0];
    }

    function shadeHex(hex, factor) {
        const num = parseInt(hex.slice(1), 16);
        const r = Math.min(255, Math.max(0, Math.round(((num >> 16) & 255) * factor)));
        const g = Math.min(255, Math.max(0, Math.round(((num >> 8) & 255) * factor)));
        const b = Math.min(255, Math.max(0, Math.round((num & 255) * factor)));
        return `rgb(${r},${g},${b})`;
    }

    function draw() {
        if (!W || !Ht) return;
        ctx.clearRect(0, 0, W, Ht);

        const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
        // مسافة كاميرا بعيدة نسبياً عشان الخطوط تفضل مستقيمة ومكعب هندسي سليم 100%
        const camDist = (N + 2) * 14;
        const scale = (Math.min(W, Ht) * 0.78) / (N + 2.8);
        const cx0 = W * 0.5, cy0 = Ht * 0.5;
        const ht = 0.455;

        const faceNormals = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
        const faceShades = faceNormals.map(fn => {
            const x1 = fn[0] * cy - fn[2] * sy;
            const z1 = fn[0] * sy + fn[2] * cy;
            const y2 = fn[1] * cp - z1 * sp;
            const z2 = fn[1] * sp + z1 * cp;
            const light = Math.max(0, x1 * -0.18 + y2 * 0.38 + z2 * 0.90);
            return 0.88 + light * 0.14;
        });

        const shadedPaths = Array.from({ length: 36 }, () => new Path2D());
        const borderPath = new Path2D();
        visibleQuads.length = 0;

        const hasAnim = anim !== null;
        const aAxis = hasAnim ? anim.axis : -1;
        const aTarget = hasAnim ? anim.target : 0;
        const aC = hasAnim ? Math.cos(anim.cur) : 1;
        const aS = hasAnim ? Math.sin(anim.cur) : 0;
        const animList = hasAnim ? [] : null;

        for (let i = 0; i < count; i++) {
            let x = px[i], y = py[i], z = pz[i];
            let vx = nx[i], vy = ny[i], vz = nz[i];
            let isMoving = false;

            if (hasAnim) {
                const coord = aAxis === 0 ? x : (aAxis === 1 ? y : z);
                if (Math.abs(coord - aTarget) < 0.05) {
                    isMoving = true;
                    if (aAxis === 0) {
                        const ny1 = aC * y - aS * z, nz1 = aS * y + aC * z; y = ny1; z = nz1;
                        const nvy = aC * vy - aS * vz, nvz = aS * vy + aC * vz; vy = nvy; vz = nvz;
                    } else if (aAxis === 1) {
                        const nx1 = aC * x + aS * z, nz1 = -aS * x + aC * z; x = nx1; z = nz1;
                        const nvx = aC * vx + aS * vz, nvz = -aS * vx + aC * vz; vx = nvx; vz = nvz;
                    } else {
                        const nx1 = aC * x - aS * y, ny1 = aS * x + aC * y; x = nx1; y = ny1;
                        const nvx = aC * vx - aS * vy, nvy = aS * vx + aC * vy; vx = nvx; vy = nvy;
                    }
                }
            }

            // فحص المواجهة للعين بدقة
            const rvx = vx * cy - vz * sy;
            const rvz = vx * sy + vz * cy;
            const fz = vy * sp + rvz * cp;
            if (fz <= 0.02) continue;

            let [ux, uy, uz, wx, wy, wz] = getBasisForNormal(vx, vy, vz, ht);
            if (isMoving) {
                if (aAxis === 0) {
                    let t1 = aC * uy - aS * uz, t2 = aS * uy + aC * uz; uy = t1; uz = t2;
                    t1 = aC * wy - aS * wz; t2 = aS * wy + aC * wz; wy = t1; wz = t2;
                } else if (aAxis === 1) {
                    let t1 = aC * ux + aS * uz, t2 = -aS * ux + aC * uz; ux = t1; uz = t2;
                    t1 = aC * wx + aS * wz, t2 = -aS * wx + aC * wz; wx = t1; wz = t2;
                } else {
                    let t1 = aC * ux - aS * uy, t2 = aS * ux + aC * uy; ux = t1; uy = t2;
                    t1 = aC * wx - aS * wy, t2 = aS * wx + aC * wy; wx = t1; wy = t2;
                }
            }

            const cX = x + vx * 0.504, cY = y + vy * 0.504, cZ = z + vz * 0.504;
            const p0 = projectPoint(cX - ux - wx, cY - uy - wy, cZ - uz - wz, cy, sy, cp, sp, camDist, scale, cx0, cy0);
            const p1 = projectPoint(cX + ux - wx, cY + uy - wy, cZ + uz - wz, cy, sy, cp, sp, camDist, scale, cx0, cy0);
            const p2 = projectPoint(cX + ux + wx, cY + uy + wy, cZ + uz + wz, cy, sy, cp, sp, camDist, scale, cx0, cy0);
            const p3 = projectPoint(cX - ux + wx, cY - uy + wy, cZ - uz + wz, cy, sy, cp, sp, camDist, scale, cx0, cy0);

            let fIdx = 0;
            if (vx > 0.5) fIdx = 0;
            else if (vx < -0.5) fIdx = 1;
            else if (vy > 0.5) fIdx = 2;
            else if (vy < -0.5) fIdx = 3;
            else if (vz > 0.5) fIdx = 4;
            else fIdx = 5;

            const quadObj = {
                i, c: col[i], fIdx,
                depth: (p0[2] + p1[2] + p2[2] + p3[2]) * 0.25,
                p0x: p0[0], p0y: p0[1], p1x: p1[0], p1y: p1[1],
                p2x: p2[0], p2y: p2[1], p3x: p3[0], p3y: p3[1]
            };

            if (hasAnim) {
                animList.push(quadObj);
            } else {
                const p = shadedPaths[col[i] * 6 + fIdx];
                p.moveTo(p0[0], p0[1]); p.lineTo(p1[0], p1[1]); p.lineTo(p2[0], p2[1]); p.lineTo(p3[0], p3[1]); p.closePath();
                borderPath.moveTo(p0[0], p0[1]); borderPath.lineTo(p1[0], p1[1]); borderPath.lineTo(p2[0], p2[1]); borderPath.lineTo(p3[0], p3[1]); borderPath.closePath();
                visibleQuads.push(quadObj);
            }
        }

        if (hasAnim) {
            animList.sort((a, b) => a.depth - b.depth);
            ctx.lineWidth = N >= 26 ? 0.35 : 0.5;
            ctx.strokeStyle = '#18243b';
            for (let k = 0; k < animList.length; k++) {
                const q = animList[k];
                ctx.beginPath();
                ctx.moveTo(q.p0x, q.p0y); ctx.lineTo(q.p1x, q.p1y); ctx.lineTo(q.p2x, q.p2y); ctx.lineTo(q.p3x, q.p3y);
                ctx.closePath();
                ctx.fillStyle = shadeHex(PALETTE[q.c], faceShades[q.fIdx]);
                ctx.fill();
                ctx.stroke();
            }
        } else {
            for (let c = 0; c < 6; c++) {
                for (let f = 0; f < 6; f++) {
                    ctx.fillStyle = shadeHex(PALETTE[c], faceShades[f]);
                    ctx.fill(shadedPaths[c * 6 + f]);
                }
            }
            ctx.lineWidth = N >= 26 ? 0.35 : 0.5;
            ctx.strokeStyle = '#18243b';
            ctx.stroke(borderPath);
        }
    }

    function loop() {
        if (anim) {
            const diff = anim.angle - anim.cur;
            if (Math.abs(diff) < 0.05) {
                const d = anim.done;
                anim = null;
                d();
            } else {
                anim.cur += diff * 0.48;
            }
            dirty = true;
        }
        if (!draggingView && (Math.abs(velYaw) > 0.0002 || Math.abs(velPitch) > 0.0002)) {
            yaw += velYaw;
            pitch = Math.max(-1.35, Math.min(1.35, pitch + velPitch));
            velYaw *= 0.86;
            velPitch *= 0.86;
            dirty = true;
        }
        if (dirty) {
            draw();
            dirty = false;
        }
        requestAnimationFrame(loop);
    }

    function updateStats() {
        document.getElementById('moves').textContent = moves;
        document.getElementById('time').textContent = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
    }
    function startTimer() { if (ticking) return; ticking = true; timer = setInterval(() => { seconds++; updateStats(); }, 1000); }
    function stopTimer() { ticking = false; clearInterval(timer); }
    function say(t, status = 'جاري اللعب') { document.getElementById('msg').textContent = t; document.getElementById('status').textContent = status; }

    function isSolved() {
        for (let i = 0; i < count; i++) {
            const c = col[i];
            if (c === 0 && nx[i] < 0.5) return false;
            if (c === 1 && nx[i] > -0.5) return false;
            if (c === 2 && ny[i] < 0.5) return false;
            if (c === 3 && ny[i] > -0.5) return false;
            if (c === 4 && nz[i] < 0.5) return false;
            if (c === 5 && nz[i] > -0.5) return false;
        }
        return true;
    }

    function applySliceInstant(axis, targetCoord, quarterTurns) {
        const angle = quarterTurns * Math.PI * 0.5;
        const c = Math.round(Math.cos(angle)), s = Math.round(Math.sin(angle));

        for (let i = 0; i < count; i++) {
            const coord = axis === 0 ? px[i] : (axis === 1 ? py[i] : pz[i]);
            if (Math.abs(coord - targetCoord) < 0.05) {
                if (axis === 0) {
                    const y = py[i], z = pz[i]; py[i] = c * y - s * z; pz[i] = s * y + c * z;
                    const vy = ny[i], vz = nz[i]; ny[i] = c * vy - s * vz; nz[i] = s * vy + c * vz;
                } else if (axis === 1) {
                    const x = px[i], z = pz[i]; px[i] = c * x + s * z; pz[i] = -s * x + c * z;
                    const vx = nx[i], vz = nz[i]; nx[i] = c * vx + s * vz; nz[i] = -s * vx + c * vz;
                } else {
                    const x = px[i], y = py[i]; px[i] = c * x - s * y; py[i] = s * x + c * y;
                    const vx = nx[i], vy = ny[i]; nx[i] = c * vx - s * vy; ny[i] = s * vx + c * vy;
                }
            }
        }
        dirty = true;
    }

    function rotateSliceAnimated(axis, targetCoord, quarterTurns, onComplete) {
        historyStack.push({ axis, targetCoord, quarterTurns });
        if (historyStack.length > 200) historyStack.shift();
        playClickSound();

        anim = {
            axis,
            target: targetCoord,
            angle: quarterTurns * Math.PI * 0.5,
            cur: 0,
            done: () => {
                applySliceInstant(axis, targetCoord, quarterTurns);
                if (onComplete) onComplete();
            }
        };
    }

    function finishMove() {
        moves++;
        updateStats();
        saveProgress();
        if (isSolved()) {
            stopTimer();
            playWinSound();
            document.getElementById('winBanner').classList.add('show');
            say('ألف مبروك! تم حل المكعب بالكامل 🎉', 'تم الحل!');
        } else {
            say('حركة موفقة! كمل التحدّي بهدوء 🌟');
        }
    }

    function pointInQuad(x, y, q) {
        const xs = [q.p0x, q.p1x, q.p2x, q.p3x];
        const ys = [q.p0y, q.p1y, q.p2y, q.p3y];
        let inside = false;
        for (let a = 0, b = 3; a < 4; b = a++) {
            const xi = xs[a], yi = ys[a], xj = xs[b], yj = ys[b];
            if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
                inside = !inside;
            }
        }
        return inside;
    }

    function findSticker(x, y) {
        for (let k = visibleQuads.length - 1; k >= 0; k--) {
            if (pointInQuad(x, y, visibleQuads[k])) {
                return visibleQuads[k].i;
            }
        }
        return -1;
    }

    function swipeTurn(sIdx, dx, dy) {
        const length = Math.hypot(dx, dy);
        if (length < 9) return false;

        const snx = Math.round(nx[sIdx]), sny = Math.round(ny[sIdx]), snz = Math.round(nz[sIdx]);
        const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);

        const tangents = [
            [1, 0, 0], [-1, 0, 0],
            [0, 1, 0], [0, -1, 0],
            [0, 0, 1], [0, 0, -1]
        ].filter(t => (t[0] * snx + t[1] * sny + t[2] * snz) === 0);

        let bestT = null, bestDot = 0.25;
        const ndx = dx / length, ndy = dy / length;

        for (const t of tangents) {
            const x1 = t[0] * cy - t[2] * sy;
            const z1 = t[0] * sy + t[2] * cy;
            const y2 = t[1] * cp - z1 * sp;
            const sx = x1;
            const sy2 = -y2;
            const sLen = Math.hypot(sx, sy2);
            if (sLen < 0.05) continue;
            const score = (ndx * sx + ndy * sy2) / sLen;
            if (score > bestDot) {
                bestDot = score;
                bestT = t;
            }
        }

        if (!bestT) return false;

        const rotAxisVec = [
            sny * bestT[2] - snz * bestT[1],
            snz * bestT[0] - snx * bestT[2],
            snx * bestT[1] - sny * bestT[0]
        ];

        const axis = rotAxisVec.findIndex(v => Math.abs(v) > 0.5);
        if (axis < 0) return false;

        const quarterTurns = Math.round(rotAxisVec[axis]);
        const targetCoord = axis === 0 ? px[sIdx] : (axis === 1 ? py[sIdx] : pz[sIdx]);

        startTimer();
        rotateSliceAnimated(axis, targetCoord, quarterTurns, finishMove);
        return true;
    }

    const pointers = new Map();
    let gesture = null, draggingView = false;

    canvas.addEventListener('pointerdown', e => {
        if (busy) return;
        canvas.setPointerCapture(e.pointerId);
        velYaw = 0; velPitch = 0;
        const rect = canvas.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (pointers.size === 1) {
            const hit = findSticker(x, y);
            if (hit >= 0) {
                gesture = { type: 'slice', startX: e.clientX, startY: e.clientY, sIdx: hit, triggered: false };
                draggingView = false;
            } else {
                gesture = { type: 'view', cx: e.clientX, cy: e.clientY };
                draggingView = true;
            }
        } else if (pointers.size >= 2) {
            const vals = [...pointers.values()];
            gesture = { type: 'view', cx: (vals[0].x + vals[1].x) / 2, cy: (vals[0].y + vals[1].y) / 2 };
            draggingView = true;
        }
    });

    canvas.addEventListener('pointermove', e => {
        if (!pointers.has(e.pointerId) || !gesture || busy) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (gesture.type === 'view') {
            let cx, cy;
            if (pointers.size >= 2) {
                const vals = [...pointers.values()];
                cx = (vals[0].x + vals[1].x) / 2; cy = (vals[0].y + vals[1].y) / 2;
            } else {
                cx = e.clientX; cy = e.clientY;
            }
            const dx = cx - gesture.cx, dy = cy - gesture.cy;
            velYaw = dx * 0.009;
            velPitch = dy * 0.009;
            yaw += velYaw;
            pitch = Math.max(-1.35, Math.min(1.35, pitch + velPitch));
            gesture.cx = cx; gesture.cy = cy;
            dirty = true;
        } else if (gesture.type === 'slice' && !gesture.triggered && !anim && pointers.size === 1) {
            const dx = e.clientX - gesture.startX, dy = e.clientY - gesture.startY;
            if (Math.hypot(dx, dy) >= 10) {
                if (swipeTurn(gesture.sIdx, dx, dy)) gesture.triggered = true;
            }
        }
    });

    function pointerEnd(e) {
        if (!pointers.has(e.pointerId)) return;
        if (gesture && gesture.type === 'slice' && !gesture.triggered && !anim && pointers.size === 1) {
            const dx = e.clientX - gesture.startX, dy = e.clientY - gesture.startY;
            if (Math.hypot(dx, dy) >= 7) {
                if (!swipeTurn(gesture.sIdx, dx, dy)) say('اسحب في اتجاه أوضح على المربع', 'جرّب مرة تانية');
            }
        }
        pointers.delete(e.pointerId);
        if (pointers.size === 0) { gesture = null; draggingView = false; }
    }
    canvas.addEventListener('pointerup', pointerEnd);
    canvas.addEventListener('pointercancel', pointerEnd);

    document.getElementById('undo').onclick = () => {
        if (busy || anim || historyStack.length === 0) return;
        const last = historyStack.pop();
        applySliceInstant(last.axis, last.targetCoord, -last.quarterTurns);
        playClickSound();
        moves = Math.max(0, moves - 1);
        updateStats();
        saveProgress();
        say('تم التراجع عن آخر حركة.', 'جاري اللعب');
    };

    document.getElementById('centerView').onclick = () => {
        yaw = -0.62; pitch = 0.44; velYaw = 0; velPitch = 0;
        dirty = true;
        say('تم توسيط زاوية الرؤية.', 'جاهز للعب');
    };

    document.getElementById('soundToggle').onclick = function () {
        soundEnabled = !soundEnabled;
        this.textContent = soundEnabled ? '🔊 الصوت: شغال' : '🔇 الصوت: مكتوم';
    };

    document.getElementById('closeWin').onclick = () => {
        document.getElementById('winBanner').classList.remove('show');
    };

    document.getElementById('reset').onclick = () => {
        if (busy) return;
        document.getElementById('winBanner').classList.remove('show');
        anim = null; stopTimer(); seconds = 0; moves = 0; historyStack = [];
        px.set(px0); py.set(py0); pz.set(pz0);
        nx.set(nx0); ny.set(ny0); nz.set(nz0);
        updateStats(); saveProgress(); dirty = true;
        say('رجع المكعب لحالته الأصلية بكل هدوء.', 'جاهز للعب');
    };

    document.getElementById('resetTime').onclick = () => {
        if (busy) return;
        stopTimer(); seconds = 0; updateStats(); saveProgress();
    };

    document.getElementById('scramble').onclick = async () => {
        if (busy || anim) return;
        document.getElementById('winBanner').classList.remove('show');
        busy = true; stopTimer(); seconds = 0; moves = 0; historyStack = []; updateStats();
        say(`بنخلط مكعب ${N}×${N}...`, 'خلط');
        let prevAxis = -1, prevCoord = 999;
        const steps = Math.max(45, N * 2);
        for (let i = 0; i < steps; i++) {
            let axis, coord;
            do {
                axis = Math.floor(Math.random() * 3);
                coord = Math.floor(Math.random() * N) - H;
            } while (axis === prevAxis && Math.abs(coord - prevCoord) < 0.05);
            prevAxis = axis;
            prevCoord = coord;
            applySliceInstant(axis, coord, Math.random() < 0.5 ? 1 : -1);
            await new Promise(r => setTimeout(r, 12));
        }
        busy = false;
        saveProgress();
        say('اتخلط المكعب! بالتوفيق يا بطل 💪', 'جاهز للتحدّي');
    };

    if (!loadProgress()) {
        buildCube(21);
    }
    resize();
    requestAnimationFrame(loop);
})();
