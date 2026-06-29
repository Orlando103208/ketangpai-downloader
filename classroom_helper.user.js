// ==UserScript==
// @name         课堂派下载助手 (PDF/PPT 导出)
// @namespace    https://github.com/shiquda/shiquda_UserScript
// @version      1.1.0
// @description  在课堂派网页端预览禁止下载的课件时，自动动态滚动扫描全部页面，多线程转换并打包下载为 PDF。
// @author       Antigravity & shiquda
// @match        *://document.ketangpai.com/*
// @match        *://www.ketangpai.com/*
// @grant        GM_addStyle
// @grant        GM_addValueChangeListener
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @connect      document.ketangpai.com
// @connect      img.ketangpai.com
// @connect      ketangpai.aliapp.com
// @connect      *
// @license      AGPL-3.0
// @require      https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js
// ==/UserScript==

(function () {
    'use strict';

    const LOG = '[课堂派下载助手]';
    const isTop = (window.parent === window);
    const isDoc = location.hostname.includes('document.ketangpai.com');

    /* ============================================================
     *  父窗口：接收 ready 信号，读取转换好的 JPEG 图片，生成 PDF 并保存
     * ============================================================ */
    if (isTop) {
        console.log(LOG, '父窗口已就绪');

        GM_addValueChangeListener('pdf_ready', function (key, oldVal, newVal) {
            if (!newVal || !newVal.total) return;
            console.log(LOG, '收到 ready 信号，准备合并 PDF。总数:', newVal.total);
            buildPDF(newVal);
        });

        function buildPDF(meta) {
            const { total, title } = meta;

            GM_setValue('pdf_status', { msg: '📄 正在读取已下载的图片...', ts: Date.now() });

            setTimeout(function () {
                try {
                    const entries = [];
                    for (let i = 0; i < total; i++) {
                        const item = GM_getValue('pdf_img_' + i, null);
                        if (item && item.data) {
                            entries.push(item);
                        }
                    }

                    console.log(LOG, `成功读取 ${entries.length}/${total} 张图片`);
                    if (entries.length === 0) {
                        GM_setValue('pdf_status', { msg: '❌ 未能读取到任何有效的图片数据', ts: Date.now() });
                        return;
                    }

                    GM_setValue('pdf_status', { msg: `📄 正在生成 PDF 并优化大小...`, ts: Date.now() });

                    // 使用第一张图片的物理尺寸作为默认 A4/PDF 比例
                    const w = entries[0].w || 1280;
                    const h = entries[0].h || 960;

                    const pdf = new jspdf.jsPDF({
                        orientation: w > h ? 'landscape' : 'portrait',
                        unit: 'px',
                        format: [w, h],
                        hotfixes: ['px_scaling']
                    });

                    let first = true;
                    let addedCount = 0;

                    for (let i = 0; i < entries.length; i++) {
                        const entry = entries[i];
                        try {
                            const pw = entry.w || w;
                            const ph = entry.h || h;
                            if (!first) {
                                pdf.addPage([pw, ph], pw > ph ? 'landscape' : 'portrait');
                            }
                            first = false;
                            pdf.addImage(entry.data, 'JPEG', 0, 0, pw, ph);
                            addedCount++;
                        } catch (e) {
                            console.warn(LOG, `第 ${i + 1} 页添加失败:`, e.message);
                        }
                    }

                    const safeName = (title || '课堂派课件').replace(/[\\/:*?"<>|]/g, '_');
                    pdf.save(safeName + '.pdf');

                    GM_setValue('pdf_status', { msg: `✅ 已成功保存！共 ${addedCount} 页`, ts: Date.now() });

                    // 清理 GM 存储释放内存
                    for (let i = 0; i < total; i++) {
                        GM_setValue('pdf_img_' + i, null);
                    }
                } catch (e) {
                    console.error(LOG, 'PDF 合并错误:', e);
                    GM_setValue('pdf_status', { msg: '❌ PDF生成失败: ' + e.message, ts: Date.now() });
                }
            }, 50);
        }

        return;
    }

    /* ============================================================
     *  iframe（document.ketangpai.com）
     * ============================================================ */
    if (!isDoc) return;
    console.log(LOG, 'iframe 已启动');

    function onReady(fn) {
        if (document.readyState !== 'loading') setTimeout(fn, 500);
        else document.addEventListener('DOMContentLoaded', () => setTimeout(fn, 500));
    }

    onReady(function () {
        // ---- UI 面板 ----
        const panel = document.createElement('div');
        panel.innerHTML = `
            <div id="ktp-st" style="margin-bottom:8px;font-size:12px;color:#aaa;">就绪</div>
            <div id="ktp-bw" style="display:none;margin-bottom:8px;background:#333;border-radius:4px;height:6px;overflow:hidden;">
                <div id="ktp-br" style="height:100%;width:0%;background:linear-gradient(90deg,#667eea,#764ba2);transition:width 0.3s;"></div>
            </div>
            <button id="ktp-bt">📥 下载为PDF</button>
        `;
        Object.assign(panel.style, {
            position: 'fixed', bottom: '30px', right: '30px', zIndex: '999999',
            padding: '14px 18px', background: 'rgba(30,30,40,0.92)',
            backdropFilter: 'blur(10px)', borderRadius: '14px',
            boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
            fontFamily: 'system-ui,-apple-system,sans-serif',
            minWidth: '220px', textAlign: 'center'
        });
        document.body.appendChild(panel);

        const stEl = document.getElementById('ktp-st');
        const bwEl = document.getElementById('ktp-bw');
        const brEl = document.getElementById('ktp-br');
        const btEl = document.getElementById('ktp-bt');
        Object.assign(btEl.style, {
            width: '100%', padding: '10px 16px',
            background: 'linear-gradient(135deg,#667eea,#764ba2)',
            color: '#fff', border: 'none', borderRadius: '10px',
            cursor: 'pointer', fontSize: '14px', fontWeight: 'bold'
        });

        const ss = t => { stEl.textContent = t; console.log(LOG, t); };
        const sp = p => { bwEl.style.display = 'block'; brEl.style.width = p + '%'; };
        const hp = () => { bwEl.style.display = 'none'; };
        const sl = ms => new Promise(r => setTimeout(r, ms));

        // 监听来自父窗口的状态反馈
        GM_addValueChangeListener('pdf_status', (k, o, v) => {
            if (v && v.msg) ss(v.msg);
        });

        let busy = false;
        btEl.onclick = async () => {
            if (busy) return;
            busy = true;
            btEl.disabled = true;
            btEl.style.opacity = '0.5';
            btEl.textContent = '⏳ 处理中...';
            hp();
            try {
                await run();
            } catch (e) {
                console.error(LOG, e);
                ss('❌ ' + e.message);
            }
            btEl.textContent = '📥 下载为PDF';
            btEl.disabled = false;
            btEl.style.opacity = '1';
            busy = false;
        };

        async function run() {
            // 1. 查找滚动容器
            ss('🔍 查找滚动容器...');
            const sc = findScroller();
            if (!sc) { alert('找不到滚动容器！请重试。'); return; }

            // 2. 回到最顶端
            sc.scrollTop = 0;
            await sl(300);

            // 3. 动态扫描全部页面 (每次下滚 1.5 页，等待 200ms，检测动态增长的 scrollHeight)
            ss('📜 正在扫描页面...');
            let step = 0, nc = 0, lc = 0;
            while (step < 300) {
                step++;
                const prevTop = sc.scrollTop;
                sc.scrollTop += sc.clientHeight * 1.5;
                
                await sl(200); // 留给懒加载和渲染 200ms

                const cnt = getURLs().length;
                const bot = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 15;
                ss(`📜 扫描进度: 已发现 ${cnt} 张图片${bot ? ' · 已到底部' : ''}`);

                if (bot) {
                    nc = (cnt === lc) ? nc + 1 : 0;
                    if (nc >= 4) break;
                    await sl(800); // 到底部多等一等
                } else {
                    nc = 0;
                }
                lc = cnt;
            }

            // 4. 收集图片真实 URL
            await sl(800);
            const urls = getURLs();
            ss(`🖼&nbsp;已扫描到 ${urls.length} 张图片，准备下载...`);
            if (urls.length === 0) {
                alert('未检测到课件图片，请确认预览区正常显示！');
                return;
            }

            // 5. 并发下载与转换 (15线程)
            ss(`⬇️ 正在下载并转换 0/${urls.length}`);
            sp(0);

            const imgD = new Array(urls.length).fill(null);
            let dn = 0;
            let pt = 0;

            async function worker() {
                while (pt < urls.length) {
                    const i = pt++;
                    const rawData = await dlImgAndConvertToJpeg(urls[i]);
                    imgD[i] = rawData;
                    dn++;
                    ss(`⬇️ 正在下载并转换 ${dn}/${urls.length}`);
                    sp(Math.round(dn / urls.length * 100));
                }
            }

            await Promise.all(Array.from({ length: 15 }, () => worker()));

            const vc = imgD.filter(Boolean).length;
            ss(`✅ 转换完成 ${vc}/${urls.length}`);
            if (vc === 0) {
                alert('所有图片转换及下载失败！');
                return;
            }

            // 6. 确定比例尺寸
            let iw = 1280, ih = 960;
            for (const b of imgD) {
                if (b && b.w) {
                    iw = b.w;
                    ih = b.h;
                    break;
                }
            }

            // 7. 获取课件标题
            let title = '课堂派课件';
            try {
                const el = window.parent.document.querySelector('.mgr-16');
                if (el) title = el.textContent.trim();
                else title = window.parent.document.title.split('-')[0].trim();
            } catch (e) {
                title = document.title || '课堂派课件';
            }

            // 8. 传输给父窗口
            ss('📤 正在传输图片数据...');
            sp(0);
            for (let i = 0; i < imgD.length; i++) {
                GM_setValue('pdf_img_' + i, imgD[i]);
                if (i % 30 === 0) {
                    sp(Math.round(i / imgD.length * 100));
                    ss(`📤 传输进度 ${i}/${imgD.length}`);
                    await sl(10);
                }
            }
            sp(100);

            // 9. 触发编译
            ss('📤 通知父窗口生成 PDF...');
            GM_setValue('pdf_ready', {
                total: imgD.length,
                width: iw,
                height: ih,
                title: title,
                ts: Date.now()
            });

            ss('⏳ 等待 PDF 生成并保存...');
        }

        // ==== 查找滚动容器 ====
        function findScroller() {
            let b = null, br = 0;
            for (const el of document.querySelectorAll('div,section,main,article')) {
                const r = el.scrollHeight - el.clientHeight;
                if (r < 50) continue;
                const s = window.getComputedStyle(el);
                const o = (s.overflow + ' ' + s.overflowY).toLowerCase();
                if (!o.includes('auto') && !o.includes('scroll')) continue;
                if (r > br) { br = r; b = el; }
            }
            if (b) return b;
            if (document.documentElement.scrollHeight - document.documentElement.clientHeight > 100) return document.documentElement;
            if (document.body.scrollHeight - document.body.clientHeight > 100) return document.body;
            return null;
        }

        // ==== 获取真实的图片链接 ====
        function getURLs() {
            const seen = new Set(), out = [];

            function getActualSrc(img) {
                const candidates = [
                    img.getAttribute('data-src'),
                    img.getAttribute('data-original'),
                    img.getAttribute('data-url'),
                    img.src
                ];
                for (const url of candidates) {
                    if (url && (url.startsWith('http') || url.startsWith('blob:'))) {
                        const lower = url.toLowerCase();
                        if (lower.includes('logo') || lower.includes('favicon') ||
                            lower.includes('avatar') || lower.includes('icon') ||
                            lower.includes('emoji') || lower.includes('blank') ||
                            lower.includes('loading') || lower.includes('placeholder')) {
                            continue;
                        }
                        return url;
                    }
                }
                return null;
            }

            for (const img of document.querySelectorAll('img')) {
                const s = getActualSrc(img);
                if (!s || seen.has(s)) continue;

                const isKtp = s.includes('ketangpai') || s.includes('aliapp');
                const isLarge = (img.naturalWidth > 150 && img.naturalHeight > 150) ||
                                (img.width > 150 && img.height > 150);

                if (isKtp || isLarge) {
                    seen.add(s);
                    out.push(s);
                }
            }
            return out;
        }

        // ==== 二进制数据转 Base64 辅助函数 ====
        function arrayBufferToBase64(buffer, mimeType) {
            let binary = '';
            const bytes = new Uint8Array(buffer);
            const len = bytes.byteLength;
            for (let i = 0; i < len; i++) {
                binary += String.fromCharCode(bytes[i]);
            }
            return `data:${mimeType};base64,` + window.btoa(binary);
        }

        // ==== 核心：智能拉取二进制图片数据，处理 Blob 并自适应 Canvas 转换 ====
        function dlImgAndConvertToJpeg(url) {
            return new Promise(async resolve => {
                try {
                    let buffer = null;
                    const isBlob = url.startsWith('blob:');
                    const isSameOrigin = url.startsWith('/') || url.includes(location.hostname);

                    // 1. 获取 ArrayBuffer
                    if (isBlob || isSameOrigin) {
                        try {
                            const response = await window.fetch(url);
                            buffer = await response.arrayBuffer();
                        } catch (fetchErr) {
                            console.error(LOG, '原生 fetch 获取 blob 失败:', url, fetchErr);
                        }
                    }

                    // 如果 fetch 失败或不适用，改用 GM_xmlhttpRequest
                    if (!buffer && !isBlob) {
                        buffer = await new Promise(res => {
                            GM_xmlhttpRequest({
                                method: 'GET',
                                url: url,
                                responseType: 'arraybuffer',
                                timeout: 8000,
                                headers: { 'Accept': 'image/*,*/*;q=0.8' },
                                onload(resp) {
                                    if (resp.response && resp.response.byteLength >= 100) res(resp.response);
                                    else res(null);
                                },
                                onerror() { res(null); },
                                ontimeout() { res(null); }
                            });
                        });
                    }

                    if (!buffer || buffer.byteLength < 100) {
                        resolve(null);
                        return;
                    }

                    // 2. 校验 MIME 类型
                    const a = new Uint8Array(buffer);
                    let mime = 'image/jpeg';
                    if (a[0] === 0x89 && a[1] === 0x50) mime = 'image/png';
                    else if (a[0] === 0x52 && a[1] === 0x49) mime = 'image/webp';
                    else if (a[0] === 0x47 && a[1] === 0x49) mime = 'image/gif';

                    // 3. 如果是 JPG 或 PNG，不经过 Canvas 渲染，直接转 Base64 导出以提升效率和安全性
                    if (mime === 'image/jpeg' || mime === 'image/png') {
                        const base64 = arrayBufferToBase64(buffer, mime);
                        const img = new Image();
                        img.src = base64;
                        img.onload = () => {
                            resolve({ data: base64, w: img.naturalWidth, h: img.naturalHeight });
                        };
                        img.onerror = () => {
                            resolve({ data: base64, w: 1280, h: 960 }); // 容错尺寸
                        };
                        return;
                    }

                    // 4. 如果是 WebP 等，通过 Canvas 转换为 JPEG 格式
                    const blob = new Blob([buffer], { type: mime });
                    const objUrl = URL.createObjectURL(blob);

                    const img = new Image();
                    img.src = objUrl;
                    img.onload = function () {
                        try {
                            const canvas = document.createElement('canvas');
                            canvas.width = img.naturalWidth;
                            canvas.height = img.naturalHeight;
                            const ctx = canvas.getContext('2d');
                            ctx.drawImage(img, 0, 0);

                            const jpegData = canvas.toDataURL('image/jpeg', 0.95);
                            URL.revokeObjectURL(objUrl);
                            resolve({
                                data: jpegData,
                                w: img.naturalWidth,
                                h: img.naturalHeight
                            });
                        } catch (e) {
                            console.error(LOG, 'Canvas 转换失败:', e);
                            URL.revokeObjectURL(objUrl);
                            // 降级：直接以 Base64 发送
                            resolve({
                                data: arrayBufferToBase64(buffer, mime),
                                w: img.naturalWidth,
                                h: img.naturalHeight
                            });
                        }
                    };
                    img.onerror = function () {
                        URL.revokeObjectURL(objUrl);
                        resolve({
                            data: arrayBufferToBase64(buffer, mime),
                            w: 1280,
                            h: 960
                        });
                    };
                } catch (e) {
                    console.error(LOG, '核心转换模块错误:', e);
                    resolve(null);
                }
            });
        }
    });
})();
