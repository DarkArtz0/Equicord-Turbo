/*
 * Vencord, a modification for Discord's desktop app
 * Copyright (c) 2022 Vendicated and contributors
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

export function makeLazy<T>(factory: () => T, attempts = 5): () => T {
    let tries = 0;
    let cache: T;
    return () => {
        if (cache === undefined && attempts > tries++) {
            cache = factory();
            if (cache === undefined && attempts === tries)
                console.error("Lazy factory failed:", factory);
        }
        return cache;
    };
}

const SYM_LAZY_TICK = Symbol("vencord.lazy.tick");
const SYM_LAZY_ATTEMPTS = Symbol("vencord.lazy.attempts");

export const SYM_LAZY_GET = Symbol.for("vencord.lazy.get");
export const SYM_LAZY_CACHED = Symbol.for("vencord.lazy.cached");

let currentTick = 0;
let tickScheduled = false;

function getCurrentTick() {
    if (!tickScheduled) {
        tickScheduled = true;
        setTimeout(() => {
            currentTick++;
            tickScheduled = false;
        }, 0);
    }
    return currentTick;
}

const baseHandler: ProxyHandler<any> = {};

for (const method of [
    "apply",
    "construct",
    "defineProperty",
    "deleteProperty",
    "getPrototypeOf",
    "has",
    "isExtensible",
    "preventExtensions",
    "set",
    "setPrototypeOf"
] as const) {
    baseHandler[method] =
        (target: any, ...args: any[]) => (Reflect[method] as any)(target[SYM_LAZY_GET](), ...args);
}

baseHandler.ownKeys = target => {
    const v = target[SYM_LAZY_GET]();
    const keys = Reflect.ownKeys(v);
    if (!keys.includes("arguments")) keys.push("arguments");
    if (!keys.includes("caller")) keys.push("caller");
    if (!keys.includes("prototype")) keys.push("prototype");
    return keys;
};

baseHandler.getOwnPropertyDescriptor = (target, p) => {
    if (p === "arguments" || p === "caller" || p === "prototype")
        return Reflect.getOwnPropertyDescriptor(target, p);

    const descriptor = Reflect.getOwnPropertyDescriptor(target[SYM_LAZY_GET](), p);

    if (descriptor) Object.defineProperty(target, p, descriptor);
    return descriptor;
};

const rootHandler: ProxyHandler<any> = {
    ...baseHandler,
    get(target, p, receiver) {
        if (p === SYM_LAZY_CACHED || p === SYM_LAZY_GET)
            return Reflect.get(target, p, receiver);

        // if we're still in the same tick, it means the lazy was immediately used.
        // thus, we lazy proxy the get access to make things like destructuring work as expected
        // meow here will also be a lazy
        // `const { meow } = findByPropsLazy("meow");`
        if (target[SYM_LAZY_TICK] === currentTick)
            return proxyLazy(
                () => Reflect.get(target[SYM_LAZY_GET](), p, receiver),
                target[SYM_LAZY_ATTEMPTS],
                true
            );
        const lazyTarget = target[SYM_LAZY_GET]();
        if (typeof lazyTarget === "object" || typeof lazyTarget === "function") {
            return Reflect.get(lazyTarget, p, receiver);
        }
        throw new Error("proxyLazy called on a primitive value");
    }
};

const childHandler: ProxyHandler<any> = {
    ...baseHandler,
    get(target, p, receiver) {
        if (p === SYM_LAZY_CACHED || p === SYM_LAZY_GET)
            return Reflect.get(target, p, receiver);

        const lazyTarget = target[SYM_LAZY_GET]();
        if (typeof lazyTarget === "object" || typeof lazyTarget === "function") {
            return Reflect.get(lazyTarget, p, receiver);
        }
        throw new Error("proxyLazy called on a primitive value");
    }
};

/**
 * Wraps the result of {@link makeLazy} in a Proxy you can consume as if it wasn't lazy.
 * On first property access, the lazy is evaluated
 * @param factory lazy factory
 * @param attempts how many times to try to evaluate the lazy before giving up
 * @returns Proxy
 *
 * Note that the example below exists already as an api, see {@link findByPropsLazy}
 * @example const mod = proxyLazy(() => findByProps("blah")); console.log(mod.blah);
 */
export function proxyLazy<T>(factory: () => T, attempts = 5, isChild = false): T {
    let tries = 0;
    const proxyDummy: any = function () { };
    proxyDummy[SYM_LAZY_CACHED] = void 0 as T | undefined;
    proxyDummy[SYM_LAZY_ATTEMPTS] = attempts;
    proxyDummy[SYM_LAZY_TICK] = isChild ? -1 : getCurrentTick();
    proxyDummy[SYM_LAZY_GET] = () => {
        if (!proxyDummy[SYM_LAZY_CACHED] && attempts > tries++) {
            proxyDummy[SYM_LAZY_CACHED] = factory();
            if (!proxyDummy[SYM_LAZY_CACHED] && attempts === tries)
                console.error("Lazy factory failed:", factory);
        }
        return proxyDummy[SYM_LAZY_CACHED];
    };

    return new Proxy(proxyDummy, isChild ? childHandler : rootHandler) as any;
}
