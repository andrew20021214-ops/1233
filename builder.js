// State
let steps = [];

// DOM Elements
const sourceScript = document.getElementById('sourceScript');
const stepsContainer = document.getElementById('stepsContainer');
const stepTemplate = document.getElementById('step-template');
const domainInput = document.getElementById('domainInput');
const resultBox = document.getElementById('result-box');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    addStep();
    loadScriptsList(); // Load analytics list if available
});

// --- Tab Switching ---
function switchTab(tabId) {
    // Hide all contents
    document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
    // Deactivate nav items
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));

    // Show target
    document.getElementById(`tab-${tabId}`).classList.remove('hidden');
    // Activate nav item
    const navItems = document.querySelectorAll('.nav-item');
    if (tabId === 'setup') navItems[0].classList.add('active');
    if (tabId === 'analytics') navItems[1].classList.add('active');
    if (tabId === 'settings') navItems[2].classList.add('active');

    // Update Title
    const titles = {
        'setup': 'Setup Key System',
        'analytics': 'Analytics',
        'settings': 'Settings'
    };
    document.getElementById('page-title').textContent = titles[tabId];
}

// --- Obfuscation Logic (Ported from Fatality) ---
function hexEncode(str) {
    let hex = '';
    for(let i = 0; i < str.length; i++) {
        hex += ('0' + str.charCodeAt(i).toString(16)).slice(-2);
    }
    return hex;
}

function genJunk(n=15) {
    const p = [
        'local _=tick()',
        'for i=1,1 do break end',
        'if false then end',
        'local t={}',
        'spawn(function()end)',
        'math.randomseed(tick())',
        'local x=0;x=nil'
    ];
    let j = ''; 
    for(let i=0;i<n;i++) j+=p[Math.floor(Math.random()*p.length)]+'\n';
    return j;
}

function xorStr(s,k) {
    let r='';
    for(let i=0;i<s.length;i++) 
        r+=String.fromCharCode(s.charCodeAt(i)^k.charCodeAt(i%k.length));
    return r;
}

function genKey(l=24) {
    const c='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let k='';
    for(let i=0;i<l;i++) k+=c[Math.floor(Math.random()*c.length)];
    return k;
}

function escapeLua(s) {
    return s.replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,'\\n');
}

function obfuscateScript() {
    const input = sourceScript.value;
    if(!input.trim()) {
        alert('Please enter some code to obfuscate!');
        return;
    }

    const key = genKey();
    const xored = xorStr(input, key);
    const hexed = hexEncode(xored);
    const junk1 = genJunk(12+Math.floor(Math.random()*8));
    const junk2 = genJunk(10+Math.floor(Math.random()*6));

    const obfCode = `--Secured by Fatality obfuscator v5
local k="${escapeLua(key)}"
local h="`+hexed+`"
${junk1}
local function h2b(h)
    local s=""
    for i=1,#h,2 do
        s=s..string.char(tonumber(h:sub(i,i+1),16))
    end
    return s
end
local function d(s)
    local r=""
    for i=1,#s do
        r=r..string.char(bit32.bxor(string.byte(s,i),string.byte(k,(i-1)%#k+1)))
    end
    return r
end
${junk2}
pcall(loadstring(d(h2b(h))))`;

    sourceScript.value = obfCode;
    alert('Script Obfuscated Successfully!');
}

// --- Step Builder Logic ---

function addStep() {
    const clone = stepTemplate.cloneNode(true);
    clone.id = ''; // Remove template ID
    clone.style.display = 'block';
    clone.classList.add('step-entry'); // For selection
    
    // Add event listener to delete button
    const deleteBtn = clone.querySelector('.delete-step');
    deleteBtn.onclick = () => {
        clone.remove();
        updateStepNumbers();
    };

    stepsContainer.appendChild(clone);
    updateStepNumbers();
}

function updateStepNumbers() {
    const entries = stepsContainer.querySelectorAll('.step-entry');
    entries.forEach((entry, index) => {
        entry.querySelector('.step-number').textContent = `Step #${index + 1}`;
    });
}

// --- API & Creation Logic ---

async function createSystem() {
    const scriptContent = sourceScript.value;
    const domain = domainInput.value.trim();

    if (!scriptContent.trim()) {
        alert('Please provide a script first!');
        return;
    }
    if (!domain) {
        alert('Please enter a Domain ID (e.g. my-script-v1)');
        return;
    }

    // Collect steps
    const stepEntries = stepsContainer.querySelectorAll('.step-entry');
    const systemSteps = [];
    let valid = true;

    stepEntries.forEach((entry) => {
        const title = entry.querySelector('.step-title').value;
        const url = entry.querySelector('.step-url').value;
        if (!title || !url) {
            valid = false;
        }
        systemSteps.push({ title, url });
    });

    if (!valid || systemSteps.length === 0) {
        alert('Please fill in all steps!');
        return;
    }

    // 1. Generate the Key
    const sessionKey = genKey(32); 

    // 2. Generate the Loadstring Content (The Loader)
    const loaderLua = generateLuaLoader(scriptContent, sessionKey, domain);

    // 3. Send to Server
    try {
        const response = await fetch('/api/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                domain: domain,
                script: loaderLua,
                steps: systemSteps,
                key: sessionKey
            })
        });

        const data = await response.json();

        if (data.success) {
            // Show Results
            resultBox.classList.remove('hidden');
            const cleanDomain = data.domain;
            
            const rawUrl = `${window.location.origin}/raw/${cleanDomain}`;
            const siteUrl = `${window.location.origin}/keysystem/${cleanDomain}`;

            document.getElementById('res-loadstring').value = `loadstring(game:HttpGet("${rawUrl}"))()`;
            document.getElementById('res-site').value = siteUrl;

            alert('System Created Successfully!');
            loadScriptsList(); // Refresh analytics list
        } else {
            alert('Error creating system: ' + data.error);
        }

    } catch (e) {
        alert('Failed to connect to server. Ensure server.js is running.');
        console.error(e);
    }
}

function generateLuaLoader(obfuscatedScript, expectedKey, domainName) {
    const keyUrl = `${window.location.origin}/keysystem/${domainName.toLowerCase()}`;
    
    return `-- Generated by KeyGuard System
-- Domain: ${domainName}

local function get_hwid()
    local hwid = ""
    pcall(function()
        if gethwid then hwid = gethwid() 
        elseif game:GetService("RbxAnalyticsService") then
            hwid = game:GetService("RbxAnalyticsService"):GetClientId()
        end
    end)
    return hwid
end

-- Check Key
local valid_key = "${expectedKey}"
local user_key = _G.KeyInput

if user_key == valid_key then
    -- Verify HWID logic if you had a DB, but for now we trust the key
    print("Key Accepted!")
    
    -- EXECUTE PAYLOAD
    ${obfuscatedScript}
else
    -- Kick / Error
    local msg = "Invalid Key! Please get a key at: ${keyUrl}"
    
    local player = game:GetService("Players").LocalPlayer
    if player then
        player:Kick("Invalid hwid, Contact owner if you dont share with you key with anyone, type in support in discord server.")
    end
    
    -- Copy Link to clipboard if possible (Synapse/Krnl)
    if setclipboard then
        setclipboard("${keyUrl}")
    end
    
    error("Invalid hwid, Contact owner if you dont share with you key with anyone, type in support in discord server.")
end
`;
}

function copyToClipboard(elementId) {
    const el = document.getElementById(elementId);
    el.select();
    document.execCommand('copy');
    // Visual feedback could be added here
}

// --- Analytics Logic ---

let analyticsCache = [];

async function loadScriptsList() {
    try {
        const res = await fetch('/api/list');
        analyticsCache = await res.json();
        
        const select = document.getElementById('analytics-select');
        select.innerHTML = '<option value="">Select a script...</option>';
        
        analyticsCache.forEach(item => {
            const option = document.createElement('option');
            option.value = item.domain;
            option.textContent = item.domain;
            select.appendChild(option);
        });
    } catch (e) {
        console.error("Failed to load analytics list", e);
    }
}

function loadAnalytics() {
    const select = document.getElementById('analytics-select');
    const domain = select.value;
    const display = document.getElementById('stats-display');

    if (!domain) {
        display.classList.add('hidden');
        return;
    }

    const data = analyticsCache.find(x => x.domain === domain);
    if (data) {
        display.classList.remove('hidden');
        document.getElementById('stat-executes').textContent = data.stats.executes;
        document.getElementById('stat-completed').textContent = data.stats.completed;
    }
}
