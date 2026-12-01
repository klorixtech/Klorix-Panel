export const FIRESTORE_RULES_SNIPPET = `rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }

    function isSignedIn() {
      return request.auth != null;
    }

    function isOwner(uid) {
      return isSignedIn() && request.auth.uid == uid;
    }

    function isAdmin() {
      return isSignedIn() && exists(/databases/$(database)/documents/admins/$(request.auth.uid));
    }

    function isValidId(id) {
      return id is string && id.size() >= 1 && id.size() <= 128 && id.matches('^[a-zA-Z0-9_\\\\-]+$');
    }

    function incoming() {
      return request.resource.data;
    }

    function existing() {
      return resource.data;
    }

    function isClaimingFirstAdmin() {
      return isSignedIn()
        && !exists(/databases/$(database)/documents/settings/system)
        && existsAfter(/databases/$(database)/documents/settings/system)
        && getAfter(/databases/$(database)/documents/settings/system).data.adminUid == request.auth.uid;
    }

    match /settings/system {
      allow get: if isSignedIn();
      allow create: if isSignedIn()
        && !exists(/databases/$(database)/documents/settings/system)
        && incoming().keys().hasAll(['adminUid', 'adminEmail', 'bootstrappedAt'])
        && incoming().keys().hasOnly(['adminUid', 'adminEmail', 'bootstrappedAt'])
        && incoming().adminUid == request.auth.uid
        && incoming().adminEmail is string && incoming().adminEmail.size() <= 200;
      allow update: if isAdmin();
    }

    match /settings/pricing {
      allow get: if isSignedIn();
      allow create: if (isAdmin() || isClaimingFirstAdmin())
        && incoming().usdToBdtRate is number && incoming().usdToBdtRate > 0 && incoming().usdToBdtRate <= 10000
        && incoming().profitMarginPercent is number && incoming().profitMarginPercent >= 0 && incoming().profitMarginPercent <= 500;
      allow update: if isAdmin()
        && incoming().usdToBdtRate is number && incoming().usdToBdtRate > 0 && incoming().usdToBdtRate <= 10000
        && incoming().profitMarginPercent is number && incoming().profitMarginPercent >= 0 && incoming().profitMarginPercent <= 500;
    }

    match /settings/provider {
      allow get, create, update, delete: if isAdmin();
    }

    match /admins/{uid} {
      allow get: if isValidId(uid) && (isOwner(uid) || isAdmin());
      allow list: if isAdmin();
      allow create: if isValidId(uid) && (isAdmin() || (isOwner(uid) && isClaimingFirstAdmin()))
        && incoming().keys().hasAll(['uid', 'email', 'createdAt'])
        && incoming().uid == uid
        && incoming().email is string && incoming().email.size() <= 200;
      allow delete: if isValidId(uid) && isAdmin() && uid != request.auth.uid;
    }

    match /users/{uid} {
      allow get: if isValidId(uid) && (isOwner(uid) || isAdmin());
      allow list: if isAdmin();
      allow create: if isValidId(uid) && isOwner(uid)
        && incoming().uid == request.auth.uid
        && incoming().email is string && incoming().email.size() <= 200
        && incoming().displayName is string && incoming().displayName.size() <= 120
        && incoming().balanceUsd == 0
        && incoming().totalSpentUsd == 0
        && incoming().totalOrders == 0
        && (
          incoming().role == 'user'
          || (incoming().role == 'admin' && (isAdmin() || isClaimingFirstAdmin()))
        );
      allow update: if isValidId(uid) && (
        isAdmin()
        || (
          isOwner(uid)
          && incoming().uid == existing().uid
          && incoming().role == existing().role
          && (
            (
              incoming().diff(existing()).affectedKeys().hasOnly(['displayName', 'updatedAt'])
              && incoming().displayName is string && incoming().displayName.size() <= 120
            )
            || (
              incoming().diff(existing()).affectedKeys().hasOnly(['balanceUsd', 'totalSpentUsd', 'totalOrders', 'updatedAt'])
              && incoming().balanceUsd is number && incoming().balanceUsd >= 0 && incoming().balanceUsd < existing().balanceUsd
              && incoming().totalSpentUsd is number && incoming().totalSpentUsd > existing().totalSpentUsd
              && incoming().totalOrders is number && incoming().totalOrders == existing().totalOrders + 1
            )
          )
        )
      );
      allow delete: if isValidId(uid) && isAdmin() && uid != request.auth.uid;
    }

    match /services/{serviceId} {
      allow get: if isValidId(serviceId) && isSignedIn();
      allow list: if isSignedIn();
      allow create, update: if isValidId(serviceId) && isAdmin()
        && incoming().serviceId is string && incoming().serviceId.size() <= 64
        && incoming().providerServiceId is string && incoming().providerServiceId.size() <= 64
        && incoming().name is string && incoming().name.size() <= 300
        && incoming().category is string && incoming().category.size() <= 200
        && incoming().providerRate is number && incoming().providerRate >= 0
        && incoming().min is number && incoming().min >= 0
        && incoming().max is number && incoming().max >= incoming().min;
      allow delete: if isValidId(serviceId) && isAdmin();
    }

    match /orders/{orderId} {
      allow get: if isValidId(orderId) && (isAdmin() || (isSignedIn() && existing().userId == request.auth.uid));
      allow list: if isAdmin() || (isSignedIn() && resource.data.userId == request.auth.uid);
      allow create: if isValidId(orderId) && isSignedIn()
        && incoming().userId == request.auth.uid
        && incoming().link is string && incoming().link.size() >= 3 && incoming().link.size() <= 600
        && incoming().quantity is number && incoming().quantity > 0
        && incoming().chargeUsd is number && incoming().chargeUsd > 0;
      allow update: if isValidId(orderId) && (
        isAdmin()
        || (
          isSignedIn()
          && existing().userId == request.auth.uid
          && incoming().userId == existing().userId
          && incoming().diff(existing()).affectedKeys().hasOnly(['status', 'startCount', 'remains', 'updatedAt'])
        )
      );
      allow delete: if isValidId(orderId) && isAdmin();
    }

    match /deposits/{depositId} {
      allow get: if isValidId(depositId) && (isAdmin() || (isSignedIn() && existing().userId == request.auth.uid));
      allow list: if isAdmin() || (isSignedIn() && resource.data.userId == request.auth.uid);
      allow create: if isValidId(depositId) && isSignedIn()
        && incoming().userId == request.auth.uid
        && incoming().method in ['bkash', 'nagad']
        && incoming().senderNumber is string && incoming().senderNumber.size() >= 6 && incoming().senderNumber.size() <= 40
        && incoming().trxId is string && incoming().trxId.size() >= 4 && incoming().trxId.size() <= 80
        && incoming().amountBdt is number && incoming().amountBdt > 0
        && incoming().exchangeRateUsed is number && incoming().exchangeRateUsed > 0
        && incoming().amountUsd is number && incoming().amountUsd > 0
        && incoming().status == 'pending';
      allow update: if isValidId(depositId) && isAdmin()
        && incoming().userId == existing().userId
        && incoming().status in ['pending', 'approved', 'rejected'];
      allow delete: if isValidId(depositId) && isAdmin();
    }

    match /syncLogs/{logId} {
      allow get: if isValidId(logId) && isAdmin();
      allow list: if isAdmin();
      allow create, update, delete: if isValidId(logId) && isAdmin();
    }
  }
}`;
