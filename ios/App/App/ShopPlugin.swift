import Foundation
import Capacitor
import StoreKit

/// Buys and restores the one-time unlock with Apple's StoreKit 2. No server and no third-party service.
@objc(ShopPlugin)
public class ShopPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShopPlugin"
    public let jsName = "Shop"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "info", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "owned", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "buy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise)
    ]
    private let productID = "io.github.sergioi1.ohmsnap.plus"
    private var updates: Task<Void, Never>?

    public override func load() {
        // Purchases that finish later: Ask to Buy approvals, bank checks, refunds, other devices.
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                guard let self, case .verified(let t) = result, t.productID == self.productID else { continue }
                await t.finish()
                self.notifyListeners("change", data: ["owned": await self.isOwned()], retainUntilConsumed: true)
            }
        }
    }
    deinit { updates?.cancel() }

    private func isOwned() async -> Bool {
        for await result in Transaction.currentEntitlements {
            if case .verified(let t) = result, t.productID == productID, t.revocationDate == nil { return true }
        }
        return false
    }

    @objc func info(_ call: CAPPluginCall) {
        Task {
            do {
                guard let p = try await Product.products(for: [productID]).first else { return call.reject("not available") }
                call.resolve(["price": p.displayPrice])
            } catch { call.reject("The App Store could not be reached") }
        }
    }

    @objc func owned(_ call: CAPPluginCall) {
        Task { call.resolve(["owned": await isOwned()]) }
    }

    @objc func buy(_ call: CAPPluginCall) {
        Task { @MainActor in
            do {
                guard let p = try await Product.products(for: [productID]).first else { return call.reject("not available") }
                switch try await p.purchase() {
                case .success(.verified(let t)):
                    await t.finish()
                    call.resolve(["state": "bought"])
                case .success(.unverified): call.reject("Apple could not confirm the purchase")
                case .pending: call.resolve(["state": "pending"])
                case .userCancelled: call.resolve(["state": "cancelled"])
                @unknown default: call.resolve(["state": "cancelled"])
                }
            } catch { call.reject("The App Store could not be reached") }
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        Task {
            if await isOwned() { return call.resolve(["owned": true]) }
            do { try await AppStore.sync() } catch StoreKitError.userCancelled { return call.resolve(["owned": false, "cancelled": true]) } catch { return call.reject("The App Store could not be reached") }
            call.resolve(["owned": await isOwned()])
        }
    }
}
