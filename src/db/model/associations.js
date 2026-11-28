import { usermodel } from "./user.model.js";
import { passengermodel } from "./passenger.model.js";
import { usersessionmodel } from "./userSession.model.js";
import { userdevicemodel } from "./userDevice.model.js";
import { passwordresetmodel } from "./passwordReset.model.js";
import { stationmodel } from "./station.model.js";
import { routemodel } from "./route.model.js";
import { vehiclemodel } from "./vehicle.model.js";
import { tripmodel } from "./trip.model.js";
import { bookingmodel } from "./booking.model.js";
import { bookingsegmentmodel } from "./bookingSegment.model.js";
import { bookingstatushistorymodel } from "./bookingStatusHistory.model.js";
import { ticketmodel } from "./ticket.model.js";
import { qrcodemodel } from "./qrCode.model.js";
import { walletmodel } from "./wallet.model.js";
import { wallettransactionmodel } from "./walletTransaction.model.js";
import { paymentmethodmodel } from "./paymentMethod.model.js";
import { paymentmodel } from "./payment.model.js";
import { invoicemodel } from "./invoice.model.js";
import { favoritelocationmodel } from "./favoriteLocation.model.js";
import { tripreviewmodel } from "./tripReview.model.js";
import { chatconversationmodel, chatfeedbackmodel, chatmessagemodel } from "./chat.model.js";
import { fraudflagmodel } from "./fraudFlag.model.js";
import { offlinescanmodel, scannerdevicemodel } from "./scannerDevice.model.js";

usermodel.hasOne(passengermodel, { foreignKey: "userId", as: "passenger", onDelete: "CASCADE" });
passengermodel.belongsTo(usermodel, { foreignKey: "userId", as: "user" });

usermodel.hasMany(usersessionmodel, { foreignKey: "userId", as: "sessions", onDelete: "CASCADE" });
usersessionmodel.belongsTo(usermodel, { foreignKey: "userId", as: "user" });

usermodel.hasMany(userdevicemodel, { foreignKey: "userId", as: "devices", onDelete: "CASCADE" });
userdevicemodel.belongsTo(usermodel, { foreignKey: "userId", as: "user" });

usermodel.hasMany(passwordresetmodel, { foreignKey: "userId", as: "passwordResets", onDelete: "CASCADE" });
passwordresetmodel.belongsTo(usermodel, { foreignKey: "userId", as: "user" });


routemodel.hasMany(tripmodel, { foreignKey: "routeId", as: "trips", onDelete: "RESTRICT" });
tripmodel.belongsTo(routemodel, { foreignKey: "routeId", as: "route" });

vehiclemodel.hasMany(tripmodel, { foreignKey: "vehicleId", as: "trips", onDelete: "RESTRICT" });
tripmodel.belongsTo(vehiclemodel, { foreignKey: "vehicleId", as: "vehicle" });

passengermodel.hasMany(bookingmodel, { foreignKey: "passengerId", as: "bookings", onDelete: "RESTRICT" });
bookingmodel.belongsTo(passengermodel, { foreignKey: "passengerId", as: "passenger" });

bookingmodel.hasMany(bookingsegmentmodel, { foreignKey: "bookingId", as: "segments", onDelete: "CASCADE" });
bookingsegmentmodel.belongsTo(bookingmodel, { foreignKey: "bookingId", as: "booking" });

tripmodel.hasMany(bookingsegmentmodel, { foreignKey: "tripId", as: "segments", onDelete: "RESTRICT" });
bookingsegmentmodel.belongsTo(tripmodel, { foreignKey: "tripId", as: "trip" });

routemodel.hasMany(bookingsegmentmodel, { foreignKey: "routeId", as: "segments", onDelete: "RESTRICT" });
bookingsegmentmodel.belongsTo(routemodel, { foreignKey: "routeId", as: "route" });

bookingmodel.hasMany(bookingstatushistorymodel, { foreignKey: "bookingId", as: "history", onDelete: "CASCADE" });
bookingstatushistorymodel.belongsTo(bookingmodel, { foreignKey: "bookingId", as: "booking" });

bookingsegmentmodel.hasOne(ticketmodel, { foreignKey: "bookingSegmentId", as: "ticket", onDelete: "CASCADE" });
ticketmodel.belongsTo(bookingsegmentmodel, { foreignKey: "bookingSegmentId", as: "segment" });

ticketmodel.hasOne(qrcodemodel, { foreignKey: "ticketId", as: "qr", onDelete: "CASCADE" });
qrcodemodel.belongsTo(ticketmodel, { foreignKey: "ticketId", as: "ticket" });

usermodel.hasMany(walletmodel, { foreignKey: "userId", as: "wallets", onDelete: "RESTRICT" });
walletmodel.belongsTo(usermodel, { foreignKey: "userId", as: "user" });

walletmodel.hasMany(wallettransactionmodel, { foreignKey: "walletId", as: "transactions", onDelete: "RESTRICT" });
wallettransactionmodel.belongsTo(walletmodel, { foreignKey: "walletId", as: "wallet" });

usermodel.hasMany(paymentmethodmodel, { foreignKey: "userId", as: "paymentMethods", onDelete: "CASCADE" });
paymentmethodmodel.belongsTo(usermodel, { foreignKey: "userId", as: "user" });

bookingmodel.hasOne(paymentmodel, { foreignKey: "bookingId", as: "payment", onDelete: "RESTRICT" });
paymentmodel.belongsTo(bookingmodel, { foreignKey: "bookingId", as: "booking" });

usermodel.hasMany(paymentmodel, { foreignKey: "userId", as: "payments", onDelete: "RESTRICT" });
paymentmodel.belongsTo(usermodel, { foreignKey: "userId", as: "user" });

paymentmethodmodel.hasMany(paymentmodel, { foreignKey: "paymentMethodId", as: "payments", onDelete: "SET NULL" });
paymentmodel.belongsTo(paymentmethodmodel, { foreignKey: "paymentMethodId", as: "paymentMethod" });

paymentmodel.hasOne(invoicemodel, { foreignKey: "paymentId", as: "invoice", onDelete: "RESTRICT" });
invoicemodel.belongsTo(paymentmodel, { foreignKey: "paymentId", as: "payment" });

bookingmodel.hasMany(invoicemodel, { foreignKey: "bookingId", as: "invoices", onDelete: "RESTRICT" });
invoicemodel.belongsTo(bookingmodel, { foreignKey: "bookingId", as: "booking" });

usermodel.hasMany(invoicemodel, { foreignKey: "userId", as: "invoices", onDelete: "RESTRICT" });
invoicemodel.belongsTo(usermodel, { foreignKey: "userId", as: "user" });


usermodel.hasMany(favoritelocationmodel, { foreignKey: "userId", as: "favorites", onDelete: "CASCADE" });
favoritelocationmodel.belongsTo(usermodel, { foreignKey: "userId", as: "user" });

usermodel.hasMany(tripreviewmodel, { foreignKey: "userId", as: "reviews", onDelete: "CASCADE" });
tripreviewmodel.belongsTo(usermodel, { foreignKey: "userId", as: "user" });
bookingmodel.hasOne(tripreviewmodel, { foreignKey: "bookingId", as: "review", onDelete: "CASCADE" });
tripreviewmodel.belongsTo(bookingmodel, { foreignKey: "bookingId", as: "booking" });

usermodel.hasMany(chatconversationmodel, { foreignKey: "userId", as: "conversations", onDelete: "CASCADE" });
chatconversationmodel.belongsTo(usermodel, { foreignKey: "userId", as: "user" });
chatconversationmodel.hasMany(chatmessagemodel, { foreignKey: "conversationId", as: "messages", onDelete: "CASCADE" });
chatmessagemodel.belongsTo(chatconversationmodel, { foreignKey: "conversationId", as: "conversation" });
chatconversationmodel.hasMany(chatfeedbackmodel, { foreignKey: "conversationId", as: "feedback", onDelete: "CASCADE" });
chatfeedbackmodel.belongsTo(chatconversationmodel, { foreignKey: "conversationId", as: "conversation" });

usermodel.hasMany(fraudflagmodel, { foreignKey: "userId", as: "fraudFlags", onDelete: "CASCADE" });
fraudflagmodel.belongsTo(usermodel, { foreignKey: "userId", as: "user" });
usermodel.hasMany(scannerdevicemodel, { foreignKey: "createdBy", as: "scanners", onDelete: "RESTRICT" });
scannerdevicemodel.belongsTo(usermodel, { foreignKey: "createdBy", as: "creator" });
scannerdevicemodel.hasMany(offlinescanmodel, { foreignKey: "deviceId", as: "offlineScans", onDelete: "CASCADE" });
offlinescanmodel.belongsTo(scannerdevicemodel, { foreignKey: "deviceId", as: "device" });
