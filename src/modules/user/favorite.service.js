import { favoritelocationmodel } from "../../db/model/index.js";
import { BadRequestExeption, conflictExeption, NotfoundExeption } from "../../common/exceptions/error.exceptions.js";
import { isUuid } from "../../common/utils/validators.js";
import { loadNetwork } from "../journey/network.js";

export const MAX_FAVORITES = 20;

const clean = (s, max) => (typeof s === "string" ? s.trim().replace(/\s+/g, " ").slice(0, max) : s);

const validate = async (body, { partial = false } = {}) => {
    const out = {};
    const { label, name, lat, lng, stationId } = body ?? {};

    if (label !== undefined || !partial) {
        if (typeof label !== "string" || !label.trim() || label.trim().length > 40) throw BadRequestExeption("label is required (up to 40 characters)");
        out.label = clean(label, 40);
    }
    if (name !== undefined) {
        if (typeof name !== "string" || name.trim().length > 120) throw BadRequestExeption("name must be text up to 120 characters");
        out.name = clean(name, 120);
    }

    const hasPoint = lat !== undefined || lng !== undefined;
    if (stationId !== undefined && stationId !== null) {
        const network = await loadNetwork();
        const station = network.stations.get(Number(stationId));
        if (!station) throw BadRequestExeption("stationId is not a known station");
        out.stationId = station.id;
        out.name ??= station.nameAr ? `${station.name} - ${station.nameAr}` : station.name;
        if (!hasPoint && station.lat !== null) {
            out.latitude = station.lat;
            out.longitude = station.lng;
        }
    }
    if (hasPoint) {
        const la = Number(lat);
        const lo = Number(lng);
        if (!Number.isFinite(la) || !Number.isFinite(lo) || la < 21 || la > 32 || lo < 24 || lo > 37) {
            throw BadRequestExeption("lat and lng must be a valid point inside Egypt");
        }
        out.latitude = la;
        out.longitude = lo;
        if (stationId === undefined && !partial) out.stationId = null;
    }
    if (!partial && out.latitude === undefined && out.stationId === undefined) {
        throw BadRequestExeption("Give a stationId or lat and lng");
    }
    if (!partial) out.name ??= out.label;
    return out;
};

export const listFavorites = async (user) => ({
    favorites: await favoritelocationmodel.findAll({ where: { userId: user.id }, order: [["createdAt", "ASC"]] })
});

export const addFavorite = async (user, body) => {
    const data = await validate(body);
    const count = await favoritelocationmodel.count({ where: { userId: user.id } });
    if (count >= MAX_FAVORITES) throw conflictExeption(`You can save up to ${MAX_FAVORITES} places`);
    if (await favoritelocationmodel.findOne({ where: { userId: user.id, label: data.label } })) {
        throw conflictExeption(`You already have a place called "${data.label}"`);
    }
    return await favoritelocationmodel.create({ ...data, userId: user.id });
};

const findMine = async (user, id) => {
    if (!isUuid(id)) throw BadRequestExeption("invalid favorite id");
    const favorite = await favoritelocationmodel.findOne({ where: { id, userId: user.id } });
    if (!favorite) throw NotfoundExeption("Favorite not found");
    return favorite;
};

export const updateFavorite = async (user, id, body) => {
    const favorite = await findMine(user, id);
    const data = await validate(body, { partial: true });
    if (!Object.keys(data).length) throw BadRequestExeption("Nothing to update");
    if (data.label && data.label !== favorite.label && (await favoritelocationmodel.findOne({ where: { userId: user.id, label: data.label } }))) {
        throw conflictExeption(`You already have a place called "${data.label}"`);
    }
    await favorite.update(data);
    return favorite;
};

export const removeFavorite = async (user, id) => {
    const favorite = await findMine(user, id);
    await favorite.destroy();
    return { deleted: true, id };
};

export const favoriteAsPlace = (favorite) =>
    favorite.latitude !== null && favorite.latitude !== undefined && favorite.stationId === null
        ? { lat: favorite.latitude, lng: favorite.longitude }
        : favorite.stationId !== null && favorite.stationId !== undefined
            ? Number(favorite.stationId)
            : { lat: favorite.latitude, lng: favorite.longitude };
